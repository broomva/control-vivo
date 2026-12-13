/**
 * Caso T20 del carril de QA (docs/casos/resultados-esperados.md): 50
 * `asignacion.crear` simultáneas compiten por el último peso libre del rubro.
 * Solo una lo aparta; las otras 49 quedan bloqueadas con CUPO_EXCEDIDO, el
 * saldo no pasa del tope y la espina sigue íntegra.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import {
  conLectura,
  conTransaccion,
  ejecutar,
  leerTablero,
  verificarEspina,
} from "../../index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../pruebas";

let base: BaseDePrueba;
const espera = 120_000;
beforeAll(async () => {
  base = await prepararBaseDePrueba();
}, espera);
afterAll(async () => {
  await base.cerrar();
}, espera);

const SOLICITUDES = 50;
const TOPE = 1_000_000n;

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

test(
  "T20: 50 solicitudes simultáneas por el último peso, solo una lo aparta",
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
           insert into actores (workspace_id,nombre,tipo,nit) values ($1,'Fondo del Cerro','publico','900123455-0') returning id
         ), rubro as (
           insert into rubros (workspace_id,codigo,nombre,frente,urgencia,tope_bps,piso_bps)
           values ($1,'ALOJAMIENTO','Alojamiento temporal','Atención',2,10000,0) returning id
         ), proveedor as (
           insert into proveedores (workspace_id,nit,razon_social,fecha_constitucion,actividad_ciiu,estado,monto_maximo_cop)
           values ($1,'900123456-8','Construcciones del Cerro S.A.S.','2015-01-01','4111','precalificado',500000000) returning id
         )
         select actor.id as "actorId", rubro.id as "rubroId", proveedor.id as "proveedorId" from actor,rubro,proveedor`,
        [workspaceId],
      );
      return { confirmar: true, valor: fila };
    });
    const aporte = await accion(workspaceId, "presupuesto.comprometer", {
      actorId: ids.actorId,
      montoCop: TOPE.toString(),
      soporte: "Acta del fondo",
    });
    expect(aporte.decision).toBe("permitido");
    const asignar = (montoCop: string) =>
      accion(workspaceId, "asignacion.crear", {
        rubroId: ids.rubroId,
        actorId: ids.actorId,
        proveedorId: ids.proveedorId,
        concepto: "Módulos de vivienda temporal",
        municipio: "El Cerro",
        montoCop,
      });

    const primera = await asignar((TOPE - 1n).toString());
    expect(primera.decision).toBe("permitido");

    const intentos = await Promise.all(
      Array.from({ length: SOLICITUDES }, () => asignar("1")),
    );
    const decisiones = intentos.map((r) => r.decision);
    expect(decisiones.filter((d) => d !== "bloqueado")).toHaveLength(1);
    expect(decisiones.filter((d) => d === "bloqueado")).toHaveLength(
      SOLICITUDES - 1,
    );
    for (const r of intentos.filter((r) => r.decision === "bloqueado"))
      expect(r.alertas.map((a) => a.codigo)).toContain("CUPO_EXCEDIDO");

    const rubro = (await leerTablero(workspaceId))?.rubros.find(
      (r) => r.rubroId === ids.rubroId,
    );
    expect(rubro).toMatchObject({
      apartadaCop: TOPE.toString(),
      disponibleCop: "0",
    });
    const filas = await conLectura((tx) =>
      tx.query<{ n: number; total: string }>(
        "select count(*)::int as n, sum(monto_cop)::text as total from asignaciones where workspace_id = $1",
        [workspaceId],
      ),
    );
    expect(filas.rows[0]).toEqual({ n: 2, total: TOPE.toString() });
    expect(
      await conLectura((tx) => verificarEspina(tx, workspaceId)),
    ).toMatchObject({ integra: true, eventos: 2 + SOLICITUDES });
  },
  espera,
);
