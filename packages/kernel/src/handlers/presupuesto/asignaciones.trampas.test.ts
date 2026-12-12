/**
 * Caso T9 del carril de QA (docs/casos/resultados-esperados.md): el reto pide
 * validar al proveedor ANTES de asignar. Un proveedor cuya actividad CIIU no
 * corresponde al rubro (3110, muebles, en ALOJAMIENTO) debe quedar en revisión
 * con PROVEEDOR_ACTIVIDAD_AJENA en `asignacion.crear`, no al facturar.
 * `test.failing` marca la brecha: cuando `asignacion.crear` la valide, la
 * prueba falla y se cambia por un `test` normal.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { conTransaccion, ejecutar } from "../../index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../pruebas";

let base: BaseDePrueba;
const espera = 60_000;
beforeAll(async () => {
  base = await prepararBaseDePrueba();
}, espera);
afterAll(async () => {
  await base.cerrar();
}, espera);

function accion(workspaceId: string, actionId: string, payload: unknown) {
  return ejecutar({
    workspaceId,
    actionId,
    payload,
    usuario: { rol: "ordenador", id: "ordenador" },
    mode: "commit",
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
  });
}

async function asignarConActividad(actividadCiiu: string) {
  const workspaceId = await base.crearWorkspace();
  const ids = await conTransaccion(async (tx) => {
    const {
      rows: [fila],
    } = await tx.query<{
      actorId: string;
      rubroId: string;
      proveedorId: string;
    }>(
      `with actor as (
         insert into actores (workspace_id,nombre,tipo,nit) values ($1,'Fondo de la Colina','publico','900123455-0') returning id
       ), rubro as (
         insert into rubros (workspace_id,codigo,nombre,frente,urgencia,tope_bps,piso_bps)
         values ($1,'ALOJAMIENTO','Alojamiento temporal','Atención',2,10000,0) returning id
       ), proveedor as (
         insert into proveedores (workspace_id,nit,razon_social,fecha_constitucion,actividad_ciiu,estado,monto_maximo_cop)
         values ($1,'900123456-8','Taller de la Colina S.A.S.','2015-01-01',$2,'precalificado',500000000) returning id
       )
       select actor.id as "actorId", rubro.id as "rubroId", proveedor.id as "proveedorId" from actor,rubro,proveedor`,
      [workspaceId, actividadCiiu],
    );
    return { confirmar: true, valor: fila };
  });
  const aporte = await accion(workspaceId, "presupuesto.comprometer", {
    actorId: ids.actorId,
    montoCop: "1000000",
    soporte: "Acta del fondo",
  });
  expect(aporte.decision).toBe("permitido");
  return accion(workspaceId, "asignacion.crear", {
    rubroId: ids.rubroId,
    actorId: ids.actorId,
    proveedorId: ids.proveedorId,
    concepto: "Módulos de vivienda temporal",
    municipio: "La Colina",
    montoCop: "100000",
  });
}

test.failing(
  "T9 (brecha): un proveedor de muebles (CIIU 3110) en Alojamiento queda en revisión al asignar",
  async () => {
    const resultado = await asignarConActividad("3110");
    expect(resultado.decision).toBe("revision");
    expect(resultado.alertas.map((a) => a.codigo)).toContain(
      "PROVEEDOR_ACTIVIDAD_AJENA",
    );
  },
  espera,
);

test(
  "control: un proveedor de construcción (CIIU 4111) en Alojamiento no recibe esa alerta",
  async () => {
    const resultado = await asignarConActividad("4111");
    expect(resultado.decision).not.toBe("bloqueado");
    expect(resultado.alertas.map((a) => a.codigo)).not.toContain(
      "PROVEEDOR_ACTIVIDAD_AJENA",
    );
  },
  espera,
);
