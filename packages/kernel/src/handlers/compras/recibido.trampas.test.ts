/**
 * Caso del carril de QA: separación de funciones en el recibido (T21 de
 * docs/casos/resultados-esperados.md). Quien solicitó o aprobó una asignación
 * no puede registrar la constancia de recibido de esa misma asignación: el
 * recibido es lo que habilita el giro, y en la vida real lo firma un
 * supervisor o receptor distinto de quien compra. pago.girar ya bloquea a
 * quien solicitó con SEGREGACION_DE_FUNCIONES; recibido.registrar todavía no.
 * Mientras exista la brecha, las pruebas marcadas con test.failing pasan; al
 * corregirla fallan y hay que cambiarlas a test.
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

/** Una asignación contratada que solicitó «ordenador-1» y aprobó «aprobador-1». */
async function asignacionContratada() {
  const workspaceId = await base.crearWorkspace();
  const asignacionId = await conTransaccion(async (tx) => {
    await tx.query(
      "update workspaces set total_comprometido_cop = 10000000 where id = $1",
      [workspaceId],
    );
    const {
      rows: [fila],
    } = await tx.query<{ id: string }>(
      `with actor as (
         insert into actores (workspace_id,nombre,tipo,nit) values ($1,'Fondo del Alba','publico','900123455-0') returning id
       ), proveedor as (
         insert into proveedores (workspace_id,nit,razon_social,fecha_constitucion,actividad_ciiu,estado,monto_maximo_cop)
         values ($1,'900123456-8','Colchones del Alba S.A.S.','2015-02-10','1399','precalificado',10000000) returning id
       ), rubro as (
         insert into rubros (workspace_id,codigo,nombre,frente,urgencia,tope_bps,contratada_cop)
         values ($1,'AYUDA_NO_ALIMENTARIA','Prueba','Emergencia',2,10000,10000000) returning id
       )
       insert into asignaciones (workspace_id,rubro_id,actor_id,proveedor_id,concepto,municipio,cantidad,monto_cop,estado,solicitada_por,aprobada_por)
       select $1,rubro.id,actor.id,proveedor.id,'Colchonetas','Villa Alba',30,10000000,'contratada','ordenador-1','aprobador-1'
         from actor,proveedor,rubro returning id`,
      [workspaceId],
    );
    return { confirmar: true, valor: fila.id };
  });
  return { workspaceId, asignacionId };
}

async function recibir(usuarioId: string) {
  const { workspaceId, asignacionId } = await asignacionContratada();
  return ejecutar({
    workspaceId,
    actionId: "recibido.registrar",
    payload: {
      asignacionId,
      cantidadEsperada: "30",
      cantidadRecibida: "30",
      receptor: "Bodega de Villa Alba",
      canal: "web",
      evidencia: { acta: "ficticia" },
    },
    usuario: { rol: "receptor", id: usuarioId },
    mode: "commit",
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
  });
}

test.failing(
  "T21: quien solicitó la asignación no registra su recibido",
  async () => {
    const resultado = await recibir("ordenador-1");
    expect(resultado.decision).toBe("bloqueado");
    expect(resultado.alertas.map((a) => a.codigo)).toContain(
      "SEGREGACION_DE_FUNCIONES",
    );
  },
  espera,
);

test.failing(
  "T21: quien aprobó la asignación no registra su recibido",
  async () => {
    const resultado = await recibir("aprobador-1");
    expect(resultado.decision).toBe("bloqueado");
    expect(resultado.alertas.map((a) => a.codigo)).toContain(
      "SEGREGACION_DE_FUNCIONES",
    );
  },
  espera,
);

test(
  "T21 control: un receptor distinto registra el recibido",
  async () => {
    const resultado = await recibir("receptor-1");
    expect(resultado.decision).toBe("permitido");
  },
  espera,
);
