import { describe, expect, test } from "bun:test";
import { resumirPaginacionAlertas } from "./paginacion";

describe("resumirPaginacionAlertas", () => {
  test("marca truncado cuando el total real supera el limite de pagina", () => {
    expect(resumirPaginacionAlertas(134, 100, 100)).toEqual({
      limite: 100,
      total: 134,
      devueltas: 100,
      truncado: true,
    });
  });

  test("no marca truncado cuando caben todas las alertas en la pagina", () => {
    expect(resumirPaginacionAlertas(100, 100, 100)).toEqual({
      limite: 100,
      total: 100,
      devueltas: 100,
      truncado: false,
    });
    expect(resumirPaginacionAlertas(42, 42, 100)).toEqual({
      limite: 100,
      total: 42,
      devueltas: 42,
      truncado: false,
    });
  });

  test("maneja cero alertas sin truncar", () => {
    expect(resumirPaginacionAlertas(0, 0, 100)).toEqual({
      limite: 100,
      total: 0,
      devueltas: 0,
      truncado: false,
    });
  });
});
