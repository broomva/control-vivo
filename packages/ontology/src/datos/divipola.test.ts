import { describe, expect, test } from "bun:test";
import { DIVIPOLA, esMunicipioValido, municipioPorCodigo } from "../index";

describe("DIVIPOLA (DANE gdxc-w37w)", () => {
  test("tiene exactamente los 1 122 registros oficiales, ordenados y con códigos de 5 dígitos", () => {
    expect(DIVIPOLA.length).toBe(1122);
    const codigos = new Set<string>();
    for (let i = 0; i < DIVIPOLA.length; i++) {
      const m = DIVIPOLA[i];
      expect(m.codigo).toMatch(/^\d{5}$/);
      expect(m.codigoDepartamento).toMatch(/^\d{2}$/);
      expect(m.municipio.length).toBeGreaterThan(0);
      expect(m.departamento.length).toBeGreaterThan(0);
      expect(codigos.has(m.codigo)).toBe(false);
      codigos.add(m.codigo);
      if (i > 0) {
        expect(DIVIPOLA[i - 1].codigo < m.codigo).toBe(true);
      }
    }
  });

  test("reconoce Bogotá (11001) y San José del Palmar (27660)", () => {
    expect(esMunicipioValido("11001")).toBe(true);
    expect(municipioPorCodigo("11001")).toEqual({
      codigo: "11001",
      municipio: "BOGOTÁ, D.C.",
      departamento: "BOGOTÁ, D.C.",
      codigoDepartamento: "11",
    });

    expect(esMunicipioValido("27660")).toBe(true);
    expect(municipioPorCodigo("27660")).toEqual({
      codigo: "27660",
      municipio: "SAN JOSÉ DEL PALMAR",
      departamento: "CHOCÓ",
      codigoDepartamento: "27",
    });
  });

  test("rechaza códigos inventados o mal formados", () => {
    expect(esMunicipioValido("99999")).toBe(false);
    expect(municipioPorCodigo("99999")).toBeNull();
    expect(esMunicipioValido("5001")).toBe(false);
    expect(municipioPorCodigo("5001")).toBeNull();
    expect(esMunicipioValido("")).toBe(false);
    expect(municipioPorCodigo("abcde")).toBeNull();
  });
});
