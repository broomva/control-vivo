import { expect, test } from "bun:test";
import {
  proponerRescate,
  proponerRescateConjunto,
  type RubroCascada,
} from "./cascada";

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

test("el rescate conjunto prioriza la urgencia y reporta el faltante exacto al agotar las fuentes", () => {
  const rubros = [
    {
      ...destino,
      rubroId: "vias",
      urgencia: 3,
      topeBps: 3000,
      contratadaCop: 303n,
    },
    { ...destino, contratadaCop: 333n },
    { ...reserva, topeBps: 3667, pisoBps: 3656 },
  ];
  // Sobre 999 pesos, Agua pasa de 332 a 333 y Vías de 299 a 300.
  expect(proponerRescateConjunto(999n, rubros)).toEqual({
    suficiente: false,
    faltanteCop: "3",
    movimientos: [
      { desdeRubroId: "reserva", haciaRubroId: "agua", bps: 1 },
      { desdeRubroId: "reserva", haciaRubroId: "vias", bps: 10 },
    ],
  });
  expect(proponerRescateConjunto(0n, rubros)).toEqual({
    suficiente: false,
    faltanteCop: "636",
    movimientos: [],
  });
});

test("un reparto inválido no propone traslados imposibles ni impide registrar el retiro", () => {
  const rubros = [
    { ...destino, topeBps: 10000, contratadaCop: 1100n },
    reserva,
  ];
  expect(proponerRescateConjunto(1000n, rubros)).toEqual({
    suficiente: false,
    faltanteCop: "100",
    movimientos: [],
  });
});
