import { describe, expect, test } from "bun:test";
import {
  formatearCop,
  formatearPorcentaje,
  leerMonto,
  mayorCop,
  proporcionBps,
  sumarCop,
} from "./formato";

describe("formatearCop", () => {
  test("agrupa miles con punto, como en Colombia", () => {
    expect(formatearCop("0")).toBe("$ 0");
    expect(formatearCop("999")).toBe("$ 999");
    expect(formatearCop("1000")).toBe("$ 1.000");
    expect(formatearCop("1234567")).toBe("$ 1.234.567");
    expect(formatearCop("150000000000")).toBe("$ 150.000.000.000");
  });

  test("no pierde precisión por encima de Number.MAX_SAFE_INTEGER", () => {
    expect(formatearCop("900719925474099312")).toBe(
      "$ 900.719.925.474.099.312",
    );
  });

  test("quita ceros a la izquierda, marca negativos y deja igual lo que no es monto", () => {
    expect(formatearCop("000120")).toBe("$ 120");
    expect(formatearCop("-2500")).toBe("−$ 2.500");
    expect(formatearCop("abc")).toBe("abc");
    expect(formatearCop("12.5")).toBe("12.5");
  });
});

describe("montos escritos por una persona", () => {
  test("acepta dígitos o miles agrupados con punto, con $ opcional", () => {
    expect(leerMonto("1500000")).toEqual({ ok: true, valor: "1500000" });
    expect(leerMonto("1.500.000")).toEqual({ ok: true, valor: "1500000" });
    expect(leerMonto("$ 2.000")).toEqual({ ok: true, valor: "2000" });
    expect(leerMonto(" 950 ")).toEqual({ ok: true, valor: "950" });
  });

  test("nunca adivina: rechaza decimales y grupos mal formados", () => {
    for (const texto of [
      "12.50",
      "1.2.3",
      "1.5",
      "1500.000.0",
      "1,500,000",
      "1.500,50",
      "2 000",
      ".500",
      "1.",
      "-100",
      "",
      "abc",
    ]) {
      const leido = leerMonto(texto);
      expect(leido.ok).toBe(false);
      if (!leido.ok) {
        expect(leido.mensaje).toContain("Monto inválido");
      }
    }
  });
});

describe("porcentajes y proporciones", () => {
  test("puntos básicos a porcentaje con coma decimal", () => {
    expect(formatearPorcentaje(1500)).toBe("15 %");
    expect(formatearPorcentaje(1250)).toBe("12,5 %");
    expect(formatearPorcentaje(1)).toBe("0,01 %");
    expect(formatearPorcentaje(10_000)).toBe("100 %");
  });

  test("proporcionBps usa BigInt y se queda entre 0 y 10 000", () => {
    expect(proporcionBps("50", "200")).toBe(2_500);
    expect(proporcionBps("1", "20000")).toBe(1);
    expect(proporcionBps("1", "20001")).toBe(1);
    expect(proporcionBps("2", "3")).toBe(6_667);
    expect(
      formatearPorcentaje(proporcionBps("20177191226", "237978857557")),
    ).toBe("8,48 %");
    expect(proporcionBps("1", "3")).toBe(3_333);
    expect(proporcionBps("300", "200")).toBe(10_000);
    expect(proporcionBps("10", "0")).toBe(0);
    expect(proporcionBps("900719925474099312", "1801439850948198624")).toBe(
      5_000,
    );
  });

  test("el redondeo no confunde una fracción positiva con cero ni con el total", () => {
    const avance = (parte: string) =>
      formatearPorcentaje(proporcionBps(parte, "100000"));
    expect(avance("99995")).toBe("99,99 %");
    expect(avance("1")).toBe("0,01 %");
    expect(avance("0")).toBe("0 %");
    expect(avance("100000")).toBe("100 %");
  });

  test("sumarCop y mayorCop operan sobre texto sin flotantes", () => {
    expect(sumarCop("900719925474099312", "1")).toBe("900719925474099313");
    expect(mayorCop("10", "9")).toBe("10");
    expect(mayorCop("10", "11")).toBe("11");
  });
});
