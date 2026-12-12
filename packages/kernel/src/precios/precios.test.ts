import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { evaluarPrecio } from "@control-vivo/ontology";
import { conLectura, conTransaccion } from "../db";
import { type BaseDePrueba, prepararBaseDePrueba } from "../pruebas";
import { type BandaACargar, cargarBandas } from "./cargar";
import { normalizarItem, normalizarUnidad } from "./catalogo";
import { buscarBanda, listarBandas } from "./lecturas";

let base: BaseDePrueba;

beforeAll(async () => {
  base = await prepararBaseDePrueba();
  await conTransaccion(async (tx) => {
    await tx.query(
      `insert into precios_referencia
         (item_clave, nombre, unidad, n, descartadas, p25_cop, mediana_cop, p75_cop,
          fuente_dataset, fuente_nombre, desde, hasta)
       values
         ('kit_aseo', 'kit de aseo personal', 'unidad', 40, 3, 8000, 10000, 12000,
          'prueba-1', 'Fuente de prueba', '2023-01-10', '2026-11-27'),
         ('agua_pet_600ml', 'agua en botella', 'caja', 12, 0, 20000, 22000, 24000,
          'prueba-1', 'Fuente de prueba', '2024-01-01', '2026-01-01')`,
    );
    return { confirmar: true, valor: null };
  });
});

afterAll(async () => {
  await base.cerrar();
});

describe("lecturas de bandas", () => {
  test("buscarBanda dentro de una transacción devuelve pesos enteros", async () => {
    const banda = await conLectura((tx) =>
      buscarBanda(tx, "kit_aseo", "unidad"),
    );
    expect(banda).toEqual({
      itemClave: "kit_aseo",
      nombre: "kit de aseo personal",
      unidad: "unidad",
      n: 40,
      p25Cop: 8_000n,
      medianaCop: 10_000n,
      p75Cop: 12_000n,
      fuenteDataset: "prueba-1",
      fuenteNombre: "Fuente de prueba",
      desde: "2023-01-10",
      hasta: "2026-11-27",
    });
    expect(evaluarPrecio({ precioUnitarioCop: 20_001n, banda }).nivel).toBe(
      "bloqueo",
    );
  });

  test("otra unidad u otro ítem no tiene banda", async () => {
    const [otraUnidad, otroItem] = await conLectura(async (tx) => [
      await buscarBanda(tx, "kit_aseo", "caja"),
      await buscarBanda(tx, "carpa", "unidad"),
    ]);
    expect(otraUnidad).toBeNull();
    expect(otroItem).toBeNull();
    expect(
      evaluarPrecio({ precioUnitarioCop: 1n, banda: otroItem }).nivel,
    ).toBe("sin_referencia");
  });

  test("una banda con pocas filas se lee, pero no juzga", async () => {
    const banda = await conLectura((tx) =>
      buscarBanda(tx, "agua_pet_600ml", "caja"),
    );
    expect(banda?.n).toBe(12);
    expect(evaluarPrecio({ precioUnitarioCop: 999_999n, banda }).nivel).toBe(
      "sin_referencia",
    );
  });

  test("listarBandas ordena por ítem y unidad", async () => {
    const bandas = await listarBandas();
    expect(bandas.map((b) => `${b.itemClave}/${b.unidad}`)).toEqual([
      "agua_pet_600ml/caja",
      "kit_aseo/unidad",
    ]);
  });
});

describe("cargarBandas", () => {
  const nueva: BandaACargar = {
    itemClave: "cobija_300g",
    nombre: "cobija de 300 g",
    unidad: "unidad",
    n: 50,
    descartadas: 2,
    p25Cop: 30_000n,
    medianaCop: 33_000n,
    p75Cop: 36_000n,
    fuenteDataset: "prueba-2",
    fuenteNombre: "Otra fuente",
    desde: "2023-02-01",
    hasta: "2026-08-26",
  };

  test("reemplaza solo las bandas de la misma fuente", async () => {
    expect(await cargarBandas("prueba-2", [nueva])).toBe(1);
    expect(
      await cargarBandas("prueba-2", [{ ...nueva, medianaCop: 34_000n }]),
    ).toBe(1);
    const bandas = await listarBandas();
    expect(bandas).toHaveLength(3);
    expect(bandas.find((b) => b.itemClave === "cobija_300g")?.medianaCop).toBe(
      34_000n,
    );
  });

  test("una banda inconsistente no deja la tabla a medias", async () => {
    const rota = { ...nueva, itemClave: "otra", p25Cop: 40_000n };
    await expect(cargarBandas("prueba-2", [nueva, rota])).rejects.toThrow();
    const bandas = await listarBandas();
    expect(bandas).toHaveLength(3);
    expect(bandas.find((b) => b.itemClave === "cobija_300g")?.medianaCop).toBe(
      34_000n,
    );
  });

  test("se niega a mezclar fuentes", async () => {
    await expect(cargarBandas("prueba-1", [nueva])).rejects.toThrow();
  });
});

describe("normalizarItem", () => {
  test("reconoce conceptos libres con tildes, mayúsculas y unidades pegadas", () => {
    expect(normalizarItem("Kits de aseo para familias damnificadas")).toBe(
      "kit_aseo",
    );
    expect(normalizarItem("KIT HIGIENE personal")).toBe("kit_aseo");
    expect(normalizarItem("Agua potable botella 600ml")).toBe("agua_pet_600ml");
    expect(normalizarItem("Arroz blanco x 500 g")).toBe("arroz_500g");
    expect(normalizarItem("Colchonetas para albergue")).toBe(
      "colchoneta_190cm",
    );
    expect(normalizarItem("Frazadas para albergue")).toBe("cobija_300g");
    expect(normalizarItem("Botiquín tipo A")).toBe("botiquin_tipo_a");
    expect(normalizarItem("botiquines TIPO B")).toBe("botiquin_tipo_b");
  });

  test("lo desconocido, lo excluido y lo ambiguo no tienen referencia", () => {
    expect(normalizarItem("Alquiler de retroexcavadora por hora")).toBeNull();
    expect(normalizarItem("Carpa para 6 personas")).toBeNull();
    expect(normalizarItem("Agua con gas 600 ml")).toBeNull();
    expect(normalizarItem("Agua en bolsa de 6 litros")).toBeNull();
    expect(normalizarItem("Colchoneta de yoga")).toBeNull();
    expect(normalizarItem("Cobija térmica")).toBeNull();
    expect(normalizarItem("Frazadas térmicas")).toBeNull();
    expect(normalizarItem("Botiquín")).toBeNull();
    expect(normalizarItem("Botiquín tipo A y tipo B")).toBeNull();
    expect(normalizarItem("")).toBeNull();
  });

  test("normalizarUnidad", () => {
    expect(normalizarUnidad("UND")).toBe("unidad");
    expect(normalizarUnidad("Unidades")).toBe("unidad");
    expect(normalizarUnidad("Cajas")).toBe("caja");
    expect(normalizarUnidad("galón")).toBeNull();
  });
});
