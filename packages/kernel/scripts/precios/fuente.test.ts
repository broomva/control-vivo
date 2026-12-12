import { afterEach, describe, expect, test } from "bun:test";
import { ITEMS_REFERENCIA } from "../../src/precios/catalogo";
import { descargarItems, MAX_PAGINAS, pesosDesdeDecimal } from "./fuente";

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

describe("descargarItems con la fuente simulada (sin red)", () => {
  const fetchReal = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = fetchReal;
  });

  test("solo entran las descripciones de la tabla curada para el ítem", async () => {
    const pagina = [
      {
        ":id": "row-1",
        fecha: "2024-03-01T00:00:00.000",
        item: "GSF01-KIT DE ASEO HOMBRE TIPO 1",
        price: "30000",
        qty: "2",
        unidad_de_medida: "Unidad",
      },
      {
        ":id": "row-2",
        fecha: "2024-03-01T00:00:00.000",
        item: "GSF01-KIT DE ASEO PARA ARMAS",
        price: "90000",
        qty: "1",
        unidad_de_medida: "Unidad",
      },
      {
        ":id": "row-3",
        fecha: "2024-03-01T00:00:00.000",
        item: "KIT DE ASEO + BOTIQUIN TIPO A",
        price: "120000",
        qty: "1",
        unidad_de_medida: "Unidad",
      },
      {
        ":id": "row-4",
        fecha: "2024-03-01T00:00:00.000",
        item: "GSF01 - KIT DE ASEO MUJER",
        price: "31000",
        qty: "1",
        unidad_de_medida: "Caja",
      },
    ];
    const pedidos: string[] = [];
    globalThis.fetch = (async (url: string | URL | Request) => {
      pedidos.push(String(url));
      return new Response(JSON.stringify(pagina), { status: 200 });
    }) as typeof fetch;
    const kit = ITEMS_REFERENCIA.filter((i) => i.clave === "kit_aseo");
    const descarga = await descargarItems(kit, { pausaMs: 0 });
    expect(pedidos).toHaveLength(1);
    expect(descarga.descargadas).toEqual({ kit_aseo: 4 });
    expect(descarga.rechazadas).toEqual({ kit_aseo: 2 });
    expect(descarga.filas.map((f) => [f.fila_id, f.unidad])).toEqual([
      ["row-1", "unidad"],
      // Aceptada por descripción, pero en una unidad que no forma banda.
      ["row-4", ""],
    ]);
  });

  test("una fuente que nunca entrega página corta aborta en el tope, sin filas", async () => {
    const llena = Array.from({ length: 1_000 }, (_, i) => ({
      ":id": `row-${i}`,
      fecha: "2024-03-01T00:00:00.000",
      item: "GSF01 KIT DE ASEO HOMBRE",
      price: "30000",
      qty: "1",
      unidad_de_medida: "Unidad",
    }));
    let pedidos = 0;
    globalThis.fetch = (async () => {
      pedidos += 1;
      return new Response(JSON.stringify(llena), { status: 200 });
    }) as unknown as typeof fetch;
    const kit = ITEMS_REFERENCIA.filter((i) => i.clave === "kit_aseo");
    await expect(
      descargarItems(kit, { maxPaginas: 3, pausaMs: 0 }),
    ).rejects.toThrow(/3 páginas completas/);
    expect(pedidos).toBe(3);
    expect(MAX_PAGINAS).toBeGreaterThan(0);
  });

  test("una unidad de la fuente con nombre del prototipo no forma banda", async () => {
    const pagina = ["constructor", "toString", "__proto__"].map((u, i) => ({
      ":id": `row-${i}`,
      fecha: "2024-03-01T00:00:00.000",
      item: "GSF01 KIT DE ASEO HOMBRE",
      price: "30000",
      qty: "1",
      unidad_de_medida: u,
    }));
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(pagina), {
        status: 200,
      })) as unknown as typeof fetch;
    const kit = ITEMS_REFERENCIA.filter((i) => i.clave === "kit_aseo");
    const descarga = await descargarItems(kit, { pausaMs: 0 });
    expect(descarga.filas.map((f) => f.unidad)).toEqual(["", "", ""]);
  });
});
