/**
 * Caso T11 del carril de QA (docs/casos/resultados-esperados.md): a un
 * proveedor que figura en la lista restrictiva (control SIMULADO y rotulado)
 * no se le asigna dinero. Se prueban tres puertas: la inscripción, las
 * variantes de escritura del NIT listado y un proveedor que ya estaba
 * precalificado y queda marcado en la lista después de inscribirse.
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

const NIT_LISTADO = "999999999999999-2";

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

const inscripcion = (nit: string) => ({
  nit,
  razonSocial: "Suministros de la Niebla S.A.S.",
  actividadCiiu: "4690",
  fechaConstitucion: "2016-03-01",
  representanteLegal: "Persona Ficticia",
  beneficiariosFinales: ["Persona Ficticia"],
  contratosPrevios: 3,
  tipoPersona: "juridica",
});

async function proveedoresDe(workspaceId: string) {
  return conTransaccion(async (tx) => {
    const { rows } = await tx.query<{ nit: string }>(
      "select nit from proveedores where workspace_id = $1",
      [workspaceId],
    );
    return { confirmar: false, valor: rows };
  });
}

test(
  "T11: el NIT listado se bloquea al inscribir y no queda proveedor",
  async () => {
    const ws = await base.crearWorkspace();
    const alta = await accion(
      ws,
      "proveedor.inscribir",
      inscripcion(NIT_LISTADO),
    );
    expect(alta.decision).toBe("bloqueado");
    expect(alta.alertas.map((a) => a.codigo)).toContain(
      "PROVEEDOR_LISTA_RESTRICTIVA",
    );
    expect(await proveedoresDe(ws)).toEqual([]);
  },
  espera,
);

test(
  "T11: ninguna variante de escritura del NIT listado logra inscribirse",
  async () => {
    const variantes = [
      " 999999999999999-2 ",
      "999.999.999.999.999-2",
      "999999999999999 - 2",
      "9999999999999992",
      "999999999999999",
      "0999999999999999-2",
    ];
    for (const nit of variantes) {
      const ws = await base.crearWorkspace();
      const alta = await accion(ws, "proveedor.inscribir", inscripcion(nit));
      expect({ nit, decision: alta.decision }).toEqual({
        nit,
        decision: "bloqueado",
      });
      expect(await proveedoresDe(ws)).toEqual([]);
    }
  },
  espera,
);

// BRECHA (QA, 12 dic 2026): la lista solo se consulta al inscribir. Un
// proveedor ya precalificado que queda marcado después (`verificacion.
// enListaRestrictiva`, que el flujo ya trata como «proveedor bloqueado» en
// lecturas/flujo.ts) recibe la asignación sin alerta. Las listas reales
// (Procuraduría, OFAC, Contraloría) cambian con el tiempo: el reto pide
// validar antes de asignar. Pasa a `test` cuando el kernel lo bloquee.
test.failing(
  "T11: un proveedor precalificado que después aparece en la lista no recibe asignación",
  async () => {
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
           insert into actores (workspace_id,nombre,tipo,nit) values ($1,'Fondo de la Niebla','publico','900123455-0') returning id
         ), rubro as (
           insert into rubros (workspace_id,codigo,nombre,frente,urgencia,tope_bps,piso_bps)
           values ($1,'ALOJAMIENTO','Alojamiento temporal','Atención',2,10000,0) returning id
         ), proveedor as (
           insert into proveedores (workspace_id,nit,razon_social,fecha_constitucion,actividad_ciiu,estado,monto_maximo_cop,verificacion)
           values ($1,'900123456-8','Construcciones de la Niebla S.A.S.','2015-01-01','4111','precalificado',500000000,
                   '{"enListaRestrictiva": true, "listaRestrictivaSimulada": true}'::jsonb) returning id
         )
         select actor.id as "actorId", rubro.id as "rubroId", proveedor.id as "proveedorId" from actor,rubro,proveedor`,
        [workspaceId],
      );
      return { confirmar: true, valor: fila };
    });
    const aporte = await accion(workspaceId, "presupuesto.comprometer", {
      actorId: ids.actorId,
      montoCop: "1000000",
      soporte: "Acta del fondo",
    });
    expect(aporte.decision).toBe("permitido");
    const asignacion = await accion(workspaceId, "asignacion.crear", {
      rubroId: ids.rubroId,
      actorId: ids.actorId,
      proveedorId: ids.proveedorId,
      concepto: "Módulos de vivienda temporal",
      municipio: "La Niebla",
      montoCop: "100000",
    });
    expect(asignacion.decision).toBe("bloqueado");
    expect(asignacion.alertas.map((a) => a.codigo)).toContain(
      "PROVEEDOR_LISTA_RESTRICTIVA",
    );
  },
  espera,
);
