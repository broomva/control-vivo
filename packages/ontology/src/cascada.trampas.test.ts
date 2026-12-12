/**
 * Casos del carril de QA (docs/casos/resultados-esperados.md en lane/qa).
 * Juego dorado: total de 10.000 millones, así 1 pb = 1.000.000 COP.
 * `test.failing` marca una brecha conocida: pasa mientras la brecha exista y
 * falla cuando se corrige, para que se cambie por un `test` normal.
 */
import { describe, expect, test } from "bun:test";
import { proponerRescate, type RubroCascada } from "./cascada";
import { estadoCupo, evaluarAsignacion } from "./cupo";

const M = 1_000_000n;
const TOTAL = 10_000n * M;

function rubro(
  rubroId: string,
  topeBps: number,
  urgencia: number,
  pisoBps: number,
  [apartada, contratada, pagada]: [number, number, number],
  esReserva = false,
): RubroCascada {
  return {
    rubroId,
    topeBps,
    urgencia,
    pisoBps,
    esReserva,
    apartadaCop: BigInt(apartada) * M,
    contratadaCop: BigInt(contratada) * M,
    pagadaCop: BigInt(pagada) * M,
  };
}

const DORADO: RubroCascada[] = [
  rubro("AGUA", 1200, 1, 1000, [100, 250, 600]),
  rubro("ALIMENTACION", 1500, 1, 1000, [200, 380, 900]),
  rubro("SALUD", 1500, 1, 1000, [0, 0, 0]),
  rubro("ALOJAMIENTO", 1000, 2, 0, [150, 250, 300]),
  rubro("ESCOMBROS", 3000, 3, 0, [400, 400, 400]),
  rubro("LOGISTICA", 1500, 4, 0, [0, 0, 0]),
  rubro("RESERVA", 300, 6, 0, [0, 0, 0], true),
];

const porId = (id: string) => {
  const encontrado = DORADO.find((r) => r.rubroId === id);
  if (!encontrado) throw new Error(`Falta el rubro ${id}`);
  return encontrado;
};

describe("QA · cupo dinámico sobre el juego dorado", () => {
  test("el juego dorado reparte exactamente el 100 %", () => {
    expect(DORADO.reduce((suma, r) => suma + r.topeBps, 0)).toBe(10_000);
  });

  test("T1: 50 M en Alimentación con 20 M libres se bloquea y faltan 30 M", () => {
    const decision = evaluarAsignacion(TOTAL, porId("ALIMENTACION"), 50n * M);
    expect(decision).toEqual({
      permitido: false,
      motivo: "CUPO_EXCEDIDO",
      faltanteCop: 30n * M,
    });
    expect(proponerRescate(TOTAL, DORADO, "ALIMENTACION", 30n * M)).toEqual({
      suficiente: true,
      movimientos: [{ desdeRubroId: "RESERVA", bps: 30 }],
    });
  });

  test("T16: lo pagado no se suma aparte; apartar 400 M en Alojamiento deja faltando 100 M", () => {
    const decision = evaluarAsignacion(TOTAL, porId("ALOJAMIENTO"), 400n * M);
    expect(decision).toEqual({
      permitido: false,
      motivo: "CUPO_EXCEDIDO",
      faltanteCop: 100n * M,
    });
  });

  test("T19: un aporte privado de 2.000 M recalcula los cupos en el acto", () => {
    const total = TOTAL + 2_000n * M;
    expect(estadoCupo(total, porId("ALIMENTACION")).disponibleCop).toBe(
      320n * M,
    );
    expect(estadoCupo(total, porId("AGUA")).disponibleCop).toBe(490n * M);
  });

  test("T2: un recorte a 7.000 M congela Agua (110 M) y Alimentación (430 M) sin tocar lo contratado ni lo pagado", () => {
    const total = 7_000n * M;
    expect(estadoCupo(total, porId("AGUA")).sinRespaldoCop).toBe(110n * M);
    expect(estadoCupo(total, porId("ALIMENTACION")).sinRespaldoCop).toBe(
      430n * M,
    );
    expect(estadoCupo(total, porId("ESCOMBROS")).congelado).toBe(false);
  });

  // Brecha T2: cada rubro congelado calcula su rescate por separado y todos
  // cuentan con la misma Reserva. Esperado: UN rescate conjunto de 773 pb
  // (Agua +158, Alimentación +615) que sale de Reserva 300 y Logística 473.
  // Cuando exista la función del rescate conjunto, llámela aquí en lugar de
  // sumar las propuestas por rubro y cambie `test.failing` por `test`.
  test.failing("T2 (brecha): el rescate de un recorte es conjunto: 773 pb desde Reserva 300 y Logística 473", () => {
    const total = 7_000n * M;
    const propuestas = ["AGUA", "ALIMENTACION"].map((id) =>
      proponerRescate(
        total,
        DORADO,
        id,
        estadoCupo(total, porId(id)).sinRespaldoCop,
      ),
    );
    const porFuente = new Map<string, number>();
    for (const movimiento of propuestas.flatMap((p) => p.movimientos)) {
      porFuente.set(
        movimiento.desdeRubroId,
        (porFuente.get(movimiento.desdeRubroId) ?? 0) + movimiento.bps,
      );
    }
    expect(propuestas.every((p) => p.suficiente)).toBe(true);
    expect(Object.fromEntries(porFuente)).toEqual({
      RESERVA: 300,
      LOGISTICA: 473,
    });
  });
});
