import { describe, expect, test } from "bun:test";
import { pesosDesdeDecimal } from "./fuente";

describe("pesosDesdeDecimal", () => {
  test("redondea a peso entero, la mitad hacia arriba, sin flotantes", () => {
    expect(pesosDesdeDecimal("5027900")).toBe(5_027_900n);
    expect(pesosDesdeDecimal("74233.399999999994")).toBe(74_233n);
    expect(pesosDesdeDecimal("28799.999999")).toBe(28_800n);
    expect(pesosDesdeDecimal("1344.5")).toBe(1_345n);
    expect(pesosDesdeDecimal("1344.49")).toBe(1_344n);
    expect(pesosDesdeDecimal("12.")).toBe(12n);
    expect(pesosDesdeDecimal("9007199254740993")).toBe(9_007_199_254_740_993n);
  });

  test("lo que no es un decimal positivo no se carga", () => {
    expect(pesosDesdeDecimal("")).toBeNull();
    expect(pesosDesdeDecimal("-5")).toBeNull();
    expect(pesosDesdeDecimal("1.5E7")).toBeNull();
    expect(pesosDesdeDecimal("1.557.080;00")).toBeNull();
  });
});
