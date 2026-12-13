/**
 * La meta del reto paso a paso sobre el escenario de demostración, desde la
 * semilla. Antes de cada paso y al final: las causas suman lo asignado al
 * peso, y ninguna causa tiene monto sin un registro en ese estado. Los
 * estados se leen con SQL propio de esta prueba, no con la lectura que se
 * prueba.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import {
  conLectura,
  leerTablero,
  leerVistaPublica,
  type MetricaReto,
} from "@control-vivo/kernel";
import {
  type BaseDePrueba,
  prepararBaseDePrueba,
} from "../../packages/kernel/src/pruebas";
import { correrEscenario, WORKSPACE_DEMO } from "./escenario";

const RAIZ = join(import.meta.dir, "..", "..");
type Causa = keyof MetricaReto["faltante"];

let base: BaseDePrueba;
const filas: { antesDe: string; metrica: MetricaReto }[] = [];

/** Qué estados de registro existen ahora, por causa. */
async function estados(): Promise<Record<Causa, boolean>> {
  const tablero = await leerTablero(WORKSPACE_DEMO);
  const congelados = (tablero?.rubros ?? [])
    .filter((r) => r.congelado)
    .map((r) => r.rubroId);
  return conLectura(async (tx) => {
    const {
      rows: [r],
    } = await tx.query<Record<string, boolean | null>>(
      `with viva as (
         select a.estado, a.monto_cop,
                (p.estado = 'precalificado' and not coalesce(p.en_lista_restrictiva, false)) as validado,
                (a.rubro_id = any($2::uuid[])) as congelado,
                coalesce((select sum(f.monto_cop) from facturas f
                           where f.workspace_id = a.workspace_id and f.asignacion_id = a.id
                             and f.estado in ('registrada', 'pagada')), 0) as validada,
                coalesce((select sum(f.monto_cop) from facturas f
                           where f.workspace_id = a.workspace_id and f.asignacion_id = a.id
                             and f.estado = 'en_revision'), 0) as retenida,
                (select count(*) from facturas f
                  where f.workspace_id = a.workspace_id and f.asignacion_id = a.id) as facturas,
                (select max(r.cantidad_esperada) from recibidos r
                  where r.workspace_id = a.workspace_id and r.asignacion_id = a.id) as esperada,
                (select sum(r.cantidad_recibida) from recibidos r
                  where r.workspace_id = a.workspace_id and r.asignacion_id = a.id) as recibida,
                exists (select 1 from alertas al
                         where al.workspace_id = a.workspace_id and al.nivel = 'revision'
                           and al.estado = 'abierta' and al.datos->>'asignacionId' = a.id::text) as alerta
           from asignaciones a
           join proveedores p on p.id = a.proveedor_id and p.workspace_id = a.workspace_id
          where a.workspace_id = $1 and a.estado <> 'anulada'
       ), apta as (
         select *, (estado = 'apartada' and alerta) as retenida_antes
           from viva where validado and not congelado
       )
       select
         (select coalesce(bool_or(not validado), false) from viva) as "proveedorNoValidadoCop",
         (select coalesce(bool_or(validado and congelado), false) from viva) as "rubroCongeladoCop",
         coalesce(bool_or(retenida_antes and facturas = 0), false) as "compraEnRevisionCop",
         coalesce(bool_or(retenida > 0), false) as "facturaEnRevisionCop",
         coalesce(bool_or(not retenida_antes and monto_cop > validada + retenida), false) as "sinFacturaCop",
         coalesce(bool_or(validada > 0 and (recibida is null or recibida < esperada)), false) as "sinRecibidoCop"
       from apta`,
      [WORKSPACE_DEMO, congelados],
    );
    return r as Record<Causa, boolean>;
  });
}

async function comprobar(antesDe: string) {
  const metrica = (await leerVistaPublica(WORKSPACE_DEMO))?.metrica;
  if (!metrica) throw new Error("sin espacio de demostración");
  filas.push({ antesDe, metrica });
  const suma = [metrica.vinculadoCop, ...Object.values(metrica.faltante)]
    .map(BigInt)
    .reduce((s, v) => s + v, 0n);
  expect([antesDe, suma.toString()]).toEqual([antesDe, metrica.asignadoCop]);
  const hay = await estados();
  for (const [causa, monto] of Object.entries(metrica.faltante)) {
    if (BigInt(monto) > 0n) {
      expect([antesDe, causa, hay[causa as Causa]]).toEqual([
        antesDe,
        causa,
        true,
      ]);
    }
  }
}

beforeAll(async () => {
  base = await prepararBaseDePrueba();
  const semilla = Bun.spawn(["bun", "packages/kernel/scripts/seed.ts"], {
    cwd: RAIZ,
    env: { ...process.env, CONTROL_VIVO_SCHEMA: base.esquema },
    stdout: "pipe",
    stderr: "pipe",
  });
  if ((await semilla.exited) !== 0) {
    throw new Error(await new Response(semilla.stderr).text());
  }
  const corrida = await correrEscenario({
    hoy: "2026-12-12",
    antesDelPaso: comprobar,
  });
  expect(corrida.ok).toBe(true);
  await comprobar("final");
}, 180_000);

afterAll(async () => {
  await base.cerrar();
});

test("cada paso del escenario: las causas cuadran y cada una tiene su registro", () => {
  // 46 pasos y la lectura final.
  expect(filas.length).toBe(47);
});

test("botiquines retenidos antes de facturar: compra en revisión, no factura en revisión", () => {
  const fila = filas.find((f) => f.antesDe === "aprobar-asig-botiquines");
  expect(fila?.metrica.faltante.compraEnRevisionCop).toBe("20000000");
  expect(fila?.metrica.faltante.facturaEnRevisionCop).toBe("0");
});

test("al final, el valor de la demostración", () => {
  expect(filas.at(-1)?.metrica).toEqual({
    asignadoCop: "262500000",
    vinculadoCop: "154000000",
    porcentajeBps: 5866,
    faltante: {
      proveedorNoValidadoCop: "0",
      rubroCongeladoCop: "0",
      compraEnRevisionCop: "0",
      facturaEnRevisionCop: "0",
      sinFacturaCop: "32500000",
      sinRecibidoCop: "76000000",
    },
    pagado: { totalCop: "154000000", vinculadoCop: "154000000" },
  });
});
