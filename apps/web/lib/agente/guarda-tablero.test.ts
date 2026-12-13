import { describe, expect, test } from "bun:test";
import type { Tablero } from "@control-vivo/ontology";
import {
  evaluarGuardaSalida,
  extraerEvidenciaDeHerramientas,
} from "./guarda-salida";

const URL_BASE = "https://control-vivo.example";

// Forma real de GET /api/lecturas/tablero (packages/kernel/src/tablero.ts).
const TABLERO = {
  perfil: "fondo_milagro",
  actualizadoEn: "2026-12-12T15:10:00.000Z",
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
      contratadaCop: "690000000",
      pagadaCop: "250000000",
      disponibleCop: "0",
      sinRespaldoCop: "40000000",
      congelado: true,
    },
  ],
} satisfies Tablero;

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
      evaluar("Salud tiene $40.000.000 sin respaldo y $0 libres.").ok,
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

  test("acepta la suma o la diferencia exacta de dos campos del mismo objeto", () => {
    // 200.000.000 apartados + 300.000.000 disponibles
    expect(evaluar("Entre apartado y disponible suman $500.000.000.").ok).toBe(
      true,
    );
    const par = {
      contratos: [{ valorCop: "715000000", pagadoCop: "203000000" }],
    };
    expect(evaluar("La diferencia es $512.000.000.", [par]).ok).toBe(true);
    expect(evaluar("La diferencia es $511.999.999.", [par]).ok).toBe(false);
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
    ]) {
      const r = evaluar(texto);
      expect(r.ok).toBe(false);
      expect(r.violaciones.map((v) => v.codigo)).toContain(
        "NUMERO_NO_RESPALDADO",
      );
    }
  });

  test("solo admite pares, sin encadenar un tercer monto", () => {
    const tres = rubros("200000000", "700000000", "300000000");
    expect(evaluar("Suman $1.200.000.000.", [tres]).ok).toBe(false);
  });

  test("la escala conserva cada peso del par y no respalda conteos", () => {
    const par = rubros("200000000", "300000000");
    expect(evaluar("Suman $500 millones.", [par]).ok).toBe(true);
    expect(evaluar("Son 500 millones de contratos.", [par]).ok).toBe(false);
    expect(
      evaluar("Suman $500 millones.", [rubros("200000001", "300000000")]).ok,
    ).toBe(false);
  });

  test("dos campos iguales permiten una diferencia de cero", () => {
    expect(
      evaluar("La diferencia es $0.", [{ valorCop: "200", pagadoCop: "200" }])
        .ok,
    ).toBe(true);
    expect(evaluar("La diferencia es $0.", [rubros("200")]).ok).toBe(false);
  });

  test("mantiene la precisión por encima de Number.MAX_SAFE_INTEGER", () => {
    const par = { valorCop: "9007199254740993", pagadoCop: "9007199254740950" };
    expect(evaluar("La diferencia es $43.", [par]).ok).toBe(true);
    expect(evaluar("La diferencia es $42.", [par]).ok).toBe(false);
  });

  test("no combina montos de resultados de herramientas distintos", () => {
    const a = rubros("200000000");
    const b = rubros("300000000");
    expect(evaluar("Suman $500.000.000.", [a, b]).ok).toBe(false);
    expect(
      evaluar("Suman $500.000.000.", [rubros("200000000", "300000000")]).ok,
    ).toBe(true);
  });

  test("un contrato y el total de la consulta no duplican su valor", () => {
    const resultado = {
      seccion: "contratos",
      totalCoincidencias: 1,
      mostrados: 1,
      valorTotalCoincidenciasCop: "250000000",
      contratos: [{ valorCop: "250000000" }],
    };
    expect(evaluar("El contrato cuesta $250.000.000.", [resultado]).ok).toBe(
      true,
    );
    expect(
      evaluar("El contrato cuesta $500.000.000.", [resultado]).violaciones.map(
        (v) => v.codigo,
      ),
    ).toContain("NUMERO_NO_RESPALDADO");
  });

  test("no suma apartada de Salud con pagada de Agua", () => {
    // Solo esos campos: en el tablero completo 700 - 300 también da 400 en Agua.
    const [agua, salud] = TABLERO.rubros;
    const datos = {
      rubros: [
        { nombre: agua.nombre, pagadaCop: agua.pagadaCop },
        { nombre: salud.nombre, apartadaCop: salud.apartadaCop },
      ],
    };
    expect(evaluar("Suman $400.000.000.", [datos]).ok).toBe(false);
  });

  test("en el tablero completo solo se suman rubros por la misma columna", () => {
    // Pagada de Agua + pagada de Salud.
    expect(evaluar("Se pagaron $550.000.000.").ok).toBe(true);
    // Apartada de Agua + pagada de Salud.
    expect(evaluar("Se pagaron $450.000.000.").ok).toBe(false);
  });

  test("no resta el faltante de Salud de lo facturado en revisión del tablero", () => {
    expect(evaluar("Quedan $80.000.000.").ok).toBe(false);
  });

  test("no combina un total con un detalle aunque aparezcan juntos", () => {
    const datos = {
      valorTotalCoincidenciasCop: "250000000",
      valorCop: "60000000",
    };
    expect(evaluar("Suman $310.000.000.", [datos]).ok).toBe(false);
  });

  test("dos filas distintas pueden sumar la misma columna incluso con valores iguales", () => {
    const datos = {
      contratos: [{ valorCop: "250000000" }, { valorCop: "250000000" }],
    };
    expect(evaluar("Suman $500.000.000.", [datos]).ok).toBe(true);
  });

  test("entre filas de una misma columna solo permite sumas", () => {
    const datos = rubros("715000000", "203000000");
    expect(evaluar("Suman $918.000.000.", [datos]).ok).toBe(true);
    expect(evaluar("La diferencia es $512.000.000.", [datos]).ok).toBe(false);
  });

  test("no suma columnas de listas diferentes ni de objetos anidados en filas", () => {
    const distintos = { a: rubros("250000000"), b: rubros("170000000") };
    const anidados = {
      filas: [
        { detalle: { valorCop: "250000000" } },
        { detalle: { valorCop: "170000000" } },
      ],
    };
    for (const datos of [distintos, anidados]) {
      expect(evaluar("Suman $420.000.000.", [datos]).ok).toBe(false);
    }
  });

  test("un monto único no se suma consigo mismo", () => {
    expect(evaluar("Suman $600.000.000.", [rubros("300000000")]).ok).toBe(
      false,
    );
  });
});
