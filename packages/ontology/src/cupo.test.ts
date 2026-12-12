import { describe, expect, test } from "bun:test";
import {
  estadoCupo,
  evaluarAsignacion,
  repartoValido,
  type SaldoRubro,
  topeCop,
} from "./cupo";

const vacio: SaldoRubro = {
  topeBps: 2_000,
  apartadaCop: 0n,
  contratadaCop: 0n,
  pagadaCop: 0n,
};

describe("tope dinámico", () => {
  test("el tope es el porcentaje del total vigente, redondeado hacia abajo", () => {
    expect(topeCop(1_000_000_000n, 2_000)).toBe(200_000_000n);
    expect(topeCop(999n, 3_333)).toBe(332n);
    expect(topeCop(0n, 5_000)).toBe(0n);
  });

  test("cuando entra presupuesto, el mismo porcentaje da más cupo", () => {
    const antes = estadoCupo(1_000_000_000n, vacio);
    const despues = estadoCupo(1_500_000_000n, vacio);
    expect(antes.disponibleCop).toBe(200_000_000n);
    expect(despues.disponibleCop).toBe(300_000_000n);
  });

  test("rechaza porcentajes fuera de rango y totales negativos", () => {
    expect(() => topeCop(100n, 10_001)).toThrow();
    expect(() => topeCop(100n, 12.5)).toThrow();
    expect(() => topeCop(-1n, 100)).toThrow();
  });
});

describe("asignación contra el cupo", () => {
  test("permite hasta el peso exacto del cupo y bloquea un peso más", () => {
    const saldo = { ...vacio, contratadaCop: 150_000_000n };
    expect(evaluarAsignacion(1_000_000_000n, saldo, 50_000_000n)).toEqual({
      permitido: true,
      disponibleDespuesCop: 0n,
    });
    expect(evaluarAsignacion(1_000_000_000n, saldo, 50_000_001n)).toEqual({
      permitido: false,
      motivo: "CUPO_EXCEDIDO",
      faltanteCop: 1n,
    });
  });

  test("apartada, contratada y pagada consumen el mismo cupo", () => {
    const saldo: SaldoRubro = {
      topeBps: 2_000,
      apartadaCop: 50_000_000n,
      contratadaCop: 60_000_000n,
      pagadaCop: 70_000_000n,
    };
    expect(estadoCupo(1_000_000_000n, saldo).disponibleCop).toBe(20_000_000n);
  });

  test("si el total baja y el rubro queda sobre su tope, se congela y muestra el faltante", () => {
    const saldo = { ...vacio, contratadaCop: 180_000_000n };
    const estado = estadoCupo(800_000_000n, saldo);
    expect(estado.topeCop).toBe(160_000_000n);
    expect(estado.sinRespaldoCop).toBe(20_000_000n);
    expect(estado.disponibleCop).toBe(0n);
    expect(estado.congelado).toBe(true);
    expect(evaluarAsignacion(800_000_000n, saldo, 1n)).toEqual({
      permitido: false,
      motivo: "RUBRO_CONGELADO",
      faltanteCop: 20_000_001n,
    });
  });

  test("al entrar presupuesto de nuevo, el rubro se descongela solo", () => {
    const saldo = { ...vacio, contratadaCop: 180_000_000n };
    expect(estadoCupo(900_000_000n, saldo).congelado).toBe(false);
    expect(estadoCupo(900_000_000n, saldo).disponibleCop).toBe(0n);
    expect(estadoCupo(1_000_000_000n, saldo).disponibleCop).toBe(20_000_000n);
  });

  test("una asignación en cero o negativa no es válida", () => {
    expect(() => evaluarAsignacion(100n, vacio, 0n)).toThrow();
  });
});

describe("reparto de topes", () => {
  test("los porcentajes deben sumar exactamente 100 %", () => {
    expect(repartoValido([5_000, 3_000, 2_000])).toBe(true);
    expect(repartoValido([5_000, 3_000, 1_999])).toBe(false);
    expect(repartoValido([10_001, -1])).toBe(false);
  });
});
