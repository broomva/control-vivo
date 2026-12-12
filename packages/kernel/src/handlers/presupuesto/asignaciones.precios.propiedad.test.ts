/**
 * Propiedad de la regla de precio en `asignacion.crear`: para cada una de las
 * descripciones de la tabla curada, una asignación a 3 veces la mediana
 * sembrada, con el precio unitario en blanco, nunca pasa como "permitido" sin
 * alertas. Con bandas de 40 compras por unidad, el precio derivado del monto y
 * la cantidad la bloquea con SOBRECOSTO.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { conTransaccion, ejecutar } from "../../index";
import { ITEMS_REFERENCIA } from "../../precios/catalogo";
import { DESCRIPCIONES_POR_ITEM } from "../../precios/descripciones";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../pruebas";

let base: BaseDePrueba;
const espera = 120_000;

/** Mediana sembrada por ítem: distinta para que un cruce de bandas se note. */
const MEDIANAS = new Map(
  ITEMS_REFERENCIA.map((item, i) => [item.clave, BigInt(10_000 * (i + 1))]),
);

let workspaceId: string;
let ids: { actorId: string; rubroId: string; proveedorId: string };

beforeAll(async () => {
  base = await prepararBaseDePrueba();
  workspaceId = await base.crearWorkspace();
  ids = await conTransaccion(async (tx) => {
    for (const item of ITEMS_REFERENCIA) {
      const mediana = MEDIANAS.get(item.clave) ?? 0n;
      const unidad = Object.values(item.unidades)[0];
      await tx.query(
        `insert into precios_referencia
           (item_clave, nombre, unidad, n, descartadas, p25_cop, mediana_cop, p75_cop,
            fuente_dataset, fuente_nombre, desde, hasta)
         values ($1, $2, $3, 40, 0, $4, $5, $6, 'prueba-1', 'Fuente de prueba',
                 '2023-01-10', '2026-11-27')`,
        [
          item.clave,
          item.nombre,
          unidad,
          ((mediana * 8n) / 10n).toString(),
          mediana.toString(),
          ((mediana * 12n) / 10n).toString(),
        ],
      );
    }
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
         values ($1,'900123456-8','Suministros de la Colina S.A.S.','2015-01-01','4111','precalificado',500000000) returning id
       )
       select actor.id as "actorId", rubro.id as "rubroId", proveedor.id as "proveedorId" from actor,rubro,proveedor`,
      [workspaceId],
    );
    return { confirmar: true, valor: fila };
  });
  const aporte = await ejecutar({
    workspaceId,
    actionId: "presupuesto.comprometer",
    payload: {
      actorId: ids.actorId,
      montoCop: "100000000",
      soporte: "Acta del fondo",
    },
    usuario: { rol: "ordenador", id: "ordenador" },
    mode: "commit",
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
  });
  expect(aporte.decision).toBe("permitido");
}, espera);

afterAll(async () => {
  await base.cerrar();
}, espera);

test(
  "a 3 veces la mediana y sin precio unitario, ninguna descripción listada pasa sin alertas",
  async () => {
    let revisadas = 0;
    for (const [clave, descripciones] of Object.entries(
      DESCRIPCIONES_POR_ITEM,
    )) {
      const mediana = MEDIANAS.get(clave) ?? 0n;
      for (const concepto of descripciones) {
        const r = await ejecutar({
          workspaceId,
          actionId: "asignacion.crear",
          payload: {
            rubroId: ids.rubroId,
            actorId: ids.actorId,
            proveedorId: ids.proveedorId,
            concepto,
            municipio: "La Colina",
            montoCop: (mediana * 3n).toString(),
            cantidad: "1",
            unidad: "Unidad",
          },
          usuario: { rol: "ordenador", id: "ordenador" },
          mode: "simulate",
          idempotencyKey: llaveDePrueba(crypto.randomUUID()),
        });
        const permitidoSinAlertas =
          r.decision === "permitido" && r.alertas.length === 0;
        expect([concepto, permitidoSinAlertas]).toEqual([concepto, false]);
        expect([concepto, r.decision, r.alertas.map((a) => a.codigo)]).toEqual([
          concepto,
          "bloqueado",
          ["SOBRECOSTO"],
        ]);
        revisadas += 1;
      }
    }
    expect(revisadas).toBe(118);
  },
  espera,
);
