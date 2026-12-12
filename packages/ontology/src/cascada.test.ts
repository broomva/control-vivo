import { expect, test } from "bun:test";
import { proponerRescate, type RubroCascada } from "./cascada";

const destino: RubroCascada = {
  rubroId: "agua",
  topeBps: 3333,
  pisoBps: 0,
  esReserva: false,
  urgencia: 1,
  apartadaCop: 0n,
  contratadaCop: 0n,
  pagadaCop: 0n,
};
const reserva = {
  ...destino,
  rubroId: "reserva",
  esReserva: true,
  topeBps: 6667,
};

test("un punto básico basta para pasar de 332 a 333 pesos sobre 999", () => {
  expect(proponerRescate(999n, [destino, reserva], "agua", 1n)).toEqual({
    suficiente: true,
    movimientos: [{ desdeRubroId: "reserva", bps: 1 }],
  });
});

test("usa primero la reserva y luego los menos urgentes, respetando pisos y saldos", () => {
  const rubros = [
    destino,
    { ...destino, rubroId: "salud", topeBps: 3000, urgencia: 2 },
    {
      ...destino,
      rubroId: "vias",
      topeBps: 3000,
      urgencia: 4,
      apartadaCop: 50n,
      contratadaCop: 50n,
      pagadaCop: 100n,
    },
    { ...reserva, topeBps: 667, pisoBps: 500 },
  ];
  // Para conservar 200 de 999 pesos se necesitan 2003 puntos básicos.
  expect(proponerRescate(999n, rubros, "agua", 120n)).toEqual({
    suficiente: true,
    movimientos: [
      { desdeRubroId: "reserva", bps: 167 },
      { desdeRubroId: "vias", bps: 997 },
      { desdeRubroId: "salud", bps: 28 },
    ],
  });
});

test("informa rescate parcial, total en cero y montos por encima de la precisión de Number", () => {
  const rubros = [destino, { ...reserva, pisoBps: 6666 }];
  expect(proponerRescate(999n, rubros, "agua", 2n)).toEqual({
    suficiente: false,
    movimientos: [{ desdeRubroId: "reserva", bps: 1 }],
  });
  expect(proponerRescate(0n, rubros, "agua", 1n)).toEqual({
    suficiente: false,
    movimientos: [],
  });
  expect(
    proponerRescate(
      900_000_000_000_000_000n,
      rubros,
      "agua",
      90_000_000_000_001n,
    ).suficiente,
  ).toBe(false);
});
