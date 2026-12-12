import { describe, expect, test } from "bun:test";
import {
  alertaDePrecio,
  type BandaPrecio,
  evaluarPrecio,
  formatearCop,
  MIN_FILAS_REFERENCIA,
  MULTIPLO_SOBRECOSTO_BPS,
  TOLERANCIA_SOBRE_P75_BPS,
  umbralRevisionCop,
  umbralSobrecostoCop,
} from "./precios";

const banda: BandaPrecio = {
  itemClave: "kit_aseo",
  nombre: "kit de aseo personal",
  unidad: "unidad",
  n: 40,
  p25Cop: 8_000n,
  medianaCop: 10_000n,
  p75Cop: 12_000n,
  fuenteDataset: "3hdv-smhz",
  fuenteNombre: "TVEC - Compras por item",
  desde: "2023-01-10",
  hasta: "2026-11-27",
};

function nivel(precio: bigint, b: BandaPrecio | null = banda) {
  return evaluarPrecio({ precioUnitarioCop: precio, banda: b }).nivel;
}

describe("parámetros de política", () => {
  test("son los valores documentados", () => {
    expect(MIN_FILAS_REFERENCIA).toBe(30);
    expect(TOLERANCIA_SOBRE_P75_BPS).toBe(1_000);
    expect(MULTIPLO_SOBRECOSTO_BPS).toBe(20_000);
  });
});

describe("sin referencia nunca alarma", () => {
  test("sin banda", () => {
    const r = evaluarPrecio({ precioUnitarioCop: 999_999_999n, banda: null });
    expect(r.nivel).toBe("sin_referencia");
    expect(r.nivel === "sin_referencia" && r.motivo).toBe("SIN_BANDA");
    expect(alertaDePrecio(r)).toBeNull();
  });

  test("con menos filas que el mínimo, peso a peso en n", () => {
    const pocas = { ...banda, n: MIN_FILAS_REFERENCIA - 1 };
    const r = evaluarPrecio({ precioUnitarioCop: 999_999_999n, banda: pocas });
    expect(r.nivel).toBe("sin_referencia");
    expect(r.nivel === "sin_referencia" && r.motivo).toBe("POCAS_FILAS");
    expect(nivel(999_999_999n, { ...banda, n: MIN_FILAS_REFERENCIA })).toBe(
      "bloqueo",
    );
  });

  test("una banda con mediana cero no es referencia", () => {
    expect(nivel(1n, { ...banda, medianaCop: 0n, p25Cop: 0n })).toBe(
      "sin_referencia",
    );
  });
});

describe("límites peso a peso", () => {
  test("umbrales con números redondos", () => {
    expect(umbralRevisionCop(banda)).toBe(13_200n);
    expect(umbralSobrecostoCop(banda)).toBe(20_000n);
  });

  test("dentro hasta el p75 más la tolerancia, revisión desde un peso más", () => {
    expect(nivel(0n)).toBe("dentro");
    expect(nivel(12_000n)).toBe("dentro");
    expect(nivel(13_200n)).toBe("dentro");
    expect(nivel(13_201n)).toBe("revision");
  });

  test("revisión hasta dos veces la mediana, bloqueo desde un peso más", () => {
    expect(nivel(20_000n)).toBe("revision");
    expect(nivel(20_001n)).toBe("bloqueo");
  });

  test("redondeo hacia abajo con números no redondos", () => {
    const b = { ...banda, medianaCop: 9_999n, p75Cop: 12_345n };
    // 12 345 × 1,1 = 13 579,5 → 13 579
    expect(umbralRevisionCop(b)).toBe(13_579n);
    expect(nivel(13_579n, b)).toBe("dentro");
    expect(nivel(13_580n, b)).toBe("revision");
    // 9 999 × 2 = 19 998
    expect(nivel(19_998n, b)).toBe("revision");
    expect(nivel(19_999n, b)).toBe("bloqueo");
  });

  test("si el p75 con tolerancia supera dos medianas, manda el bloqueo", () => {
    const b = { ...banda, p75Cop: 19_000n };
    expect(umbralRevisionCop(b)).toBe(20_900n);
    expect(nivel(20_000n, b)).toBe("dentro");
    expect(nivel(20_001n, b)).toBe("bloqueo");
  });

  test("un precio negativo es un error de programación", () => {
    expect(() => nivel(-1n)).toThrow();
  });
});

describe("explicación en una frase", () => {
  test("el bloqueo trae precio, mediana, p75, veces, n y fuente", () => {
    const r = evaluarPrecio({ precioUnitarioCop: 23_456n, banda });
    expect(r.nivel).toBe("bloqueo");
    if (r.nivel !== "bloqueo") {
      return;
    }
    expect(r.codigo).toBe("SOBRECOSTO");
    expect(r.datos).toEqual({
      itemClave: "kit_aseo",
      unidad: "unidad",
      precioUnitarioCop: "23456",
      medianaCop: "10000",
      p25Cop: "8000",
      p75Cop: "12000",
      vecesMedianaCentesimas: 234,
      n: 40,
      fuenteDataset: "3hdv-smhz",
      desde: "2023-01-10",
      hasta: "2026-11-27",
    });
    expect(r.mensaje).toContain("$23.456");
    expect(r.mensaje).toContain("2,34 veces la mediana de $10.000");
    expect(r.mensaje).toContain("p75 $12.000");
    expect(r.mensaje).toContain("40 compras");
    expect(r.mensaje).toContain("3hdv-smhz");
    const alerta = alertaDePrecio(r);
    expect(alerta?.nivel).toBe("bloqueo");
    expect(alerta?.codigo).toBe("SOBRECOSTO");
  });

  test("la revisión usa el código PRECIO_SOBRE_REFERENCIA", () => {
    const r = evaluarPrecio({ precioUnitarioCop: 15_000n, banda });
    expect(r.nivel === "revision" && r.codigo).toBe("PRECIO_SOBRE_REFERENCIA");
    expect(alertaDePrecio(r)?.nivel).toBe("revision");
  });

  test("dentro no produce alerta", () => {
    expect(
      alertaDePrecio(evaluarPrecio({ precioUnitarioCop: 9_000n, banda })),
    ).toBeNull();
  });

  test("formato de pesos", () => {
    expect(formatearCop(0n)).toBe("$0");
    expect(formatearCop(999n)).toBe("$999");
    expect(formatearCop(1_000n)).toBe("$1.000");
    expect(formatearCop(1_234_567n)).toBe("$1.234.567");
  });
});

describe("revisión de PR #4: hallazgo 4, la fuente sale de la banda", () => {
  test("el mensaje nombra banda.fuenteNombre, no un nombre fijo", () => {
    const otra = { ...banda, fuenteNombre: "SECOP II - Otra fuente" };
    const r = evaluarPrecio({ precioUnitarioCop: 30_000n, banda: otra });
    expect(r.mensaje).toContain("SECOP II - Otra fuente");
    expect(r.mensaje).not.toContain("Tienda Virtual");
  });
});
