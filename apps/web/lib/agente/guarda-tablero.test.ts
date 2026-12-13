import { describe, expect, test } from "bun:test";
import {
  evaluarGuardaSalida,
  extraerEvidenciaDeHerramientas,
} from "./guarda-salida";

const URL_BASE = "https://control-vivo.example";

// Forma real de GET /api/lecturas/tablero (packages/kernel/src/tablero.ts).
const TABLERO = {
  ok: true,
  datos: {
    workspaceId: "6f1c2f0e-3b7a-4a55-9d0e-0c2d9a1e4b11",
    nombre: "Emergencia Calima",
    totalComprometidoCop: "5000000000",
    facturadoCop: "800000000",
    facturadoEnRevisionCop: "120000000",
    alertasAbiertas: 3,
    rubros: [
      {
        rubroId: "0f6b6f55-9b4e-4f43-9f0a-2f6b8a0c7d11",
        codigo: "AGU-01",
        nombre: "Agua y saneamiento",
        frente: "agua",
        esReserva: false,
        topeBps: 3000,
        topeCop: "1500000000",
        apartadaCop: "200000000",
        contratadaCop: "700000000",
        pagadaCop: "300000000",
        disponibleCop: "300000000",
        sinRespaldoCop: "0",
        congelado: false,
      },
      {
        rubroId: "5c0e2a33-4f71-45a8-8f06-6e0a9c3b2d22",
        codigo: "SAL-02",
        nombre: "Salud",
        frente: "salud",
        esReserva: false,
        topeBps: 2000,
        topeCop: "1000000000",
        apartadaCop: "100000000",
        contratadaCop: "450000000",
        pagadaCop: "250000000",
        disponibleCop: "200000000",
        sinRespaldoCop: "40000000",
        congelado: true,
      },
    ],
  },
};

const evaluar = (texto: string, resultados: unknown[] = [TABLERO]) =>
  evaluarGuardaSalida({
    texto,
    resultadosHerramientas: resultados,
    urlBase: URL_BASE,
    rol: "coordinador",
  });

const rubros = (...disponibles: string[]) => ({
  datos: {
    rubros: disponibles.map((disponibleCop, i) => ({
      nombre: `Rubro ${i}`,
      disponibleCop,
    })),
  },
});

describe("guarda de salida: montos del tablero (BRO-4455)", () => {
  test("los montos de rubros[] respaldan la cifra", () => {
    expect(
      evaluar(
        "Agua y saneamiento tiene $1.500.000.000 de tope, $200.000.000 apartados, $700.000.000 contratados y $300.000.000 disponibles.",
      ).ok,
    ).toBe(true);
    expect(
      evaluar("Salud tiene $40.000.000 sin respaldo y $200.000.000 libres.").ok,
    ).toBe(true);
    expect(evaluar("Salud tiene $1.000.000.000 de tope (20 %).").ok).toBe(true);
  });

  test("los códigos e identificadores del rubro siguen sin ser evidencia", () => {
    const { numeros, cifrasTexto } = extraerEvidenciaDeHerramientas([TABLERO]);
    expect(numeros.cop.has("300000000")).toBe(true);
    for (const valor of ["1", "2", "01", "02"]) {
      expect(numeros.conteo.has(valor)).toBe(false);
      expect(cifrasTexto.has(valor)).toBe(false);
    }
    // Un funcionario puede ver el código; el público sigue sin verlo.
    const publico = evaluarGuardaSalida({
      texto: "El rubro AGU-01 tiene $300.000.000 disponibles.",
      resultadosHerramientas: [TABLERO],
      urlBase: URL_BASE,
    });
    expect(publico.violaciones.map((v) => v.codigo)).toContain(
      "CODIGO_RUBRO_INTERNO",
    );
  });

  test("acepta la suma o la diferencia exacta de dos montos del mismo resultado", () => {
    // 200.000.000 apartados + 300.000.000 disponibles
    expect(evaluar("Entre apartado y disponible suman $500.000.000.").ok).toBe(
      true,
    );
    // 1.500.000.000 de tope - 700.000.000 contratados
    expect(evaluar("A Agua le faltan $800.000.000 para su tope.").ok).toBe(
      true,
    );
    // 300.000.000 pagados + 300.000.000 disponibles (dos montos reales iguales)
    expect(evaluar("Agua tiene $600.000.000 entre pagado y libre.").ok).toBe(
      true,
    );
    expect(evaluar("Quedan 500.000.000 pesos por asignar.").ok).toBe(true);
  });

  test("rechaza un monto inventado o que no es un par exacto", () => {
    for (const texto of [
      "Agua tiene $123.456.789 disponibles.",
      // un peso por encima de 200.000.000 + 300.000.000
      "Entre apartado y disponible suman $500.000.001.",
      // 200.000.000 + 700.000.000 + 300.000.000 son tres montos, no un par
      "Agua suma $1.111.000.000 entre apartado, contratado y libre.",
    ]) {
      const r = evaluar(texto);
      expect(r.ok).toBe(false);
      expect(r.violaciones.map((v) => v.codigo)).toContain(
        "NUMERO_NO_RESPALDADO",
      );
    }
  });

  test("no combina montos de resultados de herramientas distintos", () => {
    const a = rubros("200000000");
    const b = rubros("300000000");
    expect(evaluar("Suman $500.000.000.", [a, b]).ok).toBe(false);
    expect(
      evaluar("Suman $500.000.000.", [rubros("200000000", "300000000")]).ok,
    ).toBe(true);
  });

  test("un monto único no se suma consigo mismo", () => {
    expect(evaluar("Suman $600.000.000.", [rubros("300000000")]).ok).toBe(
      false,
    );
  });
});
