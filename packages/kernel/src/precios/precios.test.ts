import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { evaluarPrecio } from "@control-vivo/ontology";
import { conLectura, conTransaccion } from "../db";
import { type BaseDePrueba, prepararBaseDePrueba } from "../pruebas";
import { type BandaACargar, cargarBandas } from "./cargar";
import {
  aceptaDescripcion,
  ITEMS_REFERENCIA,
  normalizarDescripcion,
  normalizarItem,
  normalizarUnidad,
  TABLA_DESCRIPCIONES,
} from "./catalogo";
import { DESCRIPCIONES_POR_ITEM } from "./descripciones";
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

describe("normalizarUnidad", () => {
  test("sinónimos de la fuente", () => {
    expect(normalizarUnidad("UND")).toBe("unidad");
    expect(normalizarUnidad("Unidades")).toBe("unidad");
    expect(normalizarUnidad("Cajas")).toBe("caja");
    expect(normalizarUnidad("galón")).toBeNull();
  });

  test("constructor y toString no son unidades (revisión 1, hallazgo 3)", () => {
    expect(normalizarUnidad("constructor")).toBeNull();
    expect(normalizarUnidad("toString")).toBeNull();
    expect(normalizarUnidad("__proto__")).toBeNull();
  });

  test("agua solo por caja y lo demás solo por unidad (revisión 1, hallazgo 2)", () => {
    for (const item of ITEMS_REFERENCIA) {
      expect(item.unidades).toEqual(
        item.clave === "agua_pet_600ml"
          ? { Caja: "caja" }
          : { Unidad: "unidad" },
      );
    }
  });
});

describe("normalizarDescripcion no quita nada", () => {
  test("solo minúsculas, tildes, separadores y bordes", () => {
    expect(
      normalizarDescripcion(
        "  GSF01- Botiquín PORTÁTIL tipo A cod: 900507277 ",
      ),
    ).toBe("gsf01 botiquin portatil tipo a cod 900507277");
    expect(normalizarDescripcion("80x190x14cm (2024)")).toBe(
      "80x190x14cm 2024",
    );
    expect(normalizarDescripcion("pequeño")).toBe("pequeno");
    expect(normalizarDescripcion("—")).toBe("");
  });
});

describe("revisión 4 de PR #4 (a): un signo con sentido no se vuelve espacio", () => {
  test("+, ×, ½, ², %, °, coma o punto decimal y fracción: sin referencia", () => {
    for (const texto of [
      "KIT DE ASEO + BOTIQUIN TIPO A",
      "Colchoneta 80×190",
      "Arroz ½ libra",
      "Lona 2 m²",
      "Colchoneta 9,5 cm",
      "Arroz 1.500 gr",
      "Arroz 1/2 libra",
      "Alcohol 70%",
      "N° 5",
    ]) {
      expect([texto, normalizarDescripcion(texto)]).toEqual([texto, null]);
      expect(normalizarItem(texto)).toBeNull();
    }
  });

  test("ningún signo con sentido entre dos tokens de una entrada lleva a esa entrada", () => {
    for (const descripcion of TABLA_DESCRIPCIONES.keys()) {
      const [primero, ...resto] = descripcion.split(" ");
      for (const signo of ["+", "×", "½", "²", "%", "°"]) {
        const texto = `${primero} ${signo} ${resto.join(" ")}`;
        expect([texto, normalizarItem(texto)]).toEqual([texto, null]);
      }
      // "150 220" en la tabla no se alcanza desde "150,220" ni "150.220".
      for (const signo of [",", ".", "/"]) {
        const texto = descripcion.replace(/(\d) (\d)/, `$1${signo}$2`);
        if (texto !== descripcion) {
          expect([texto, normalizarItem(texto)]).toEqual([texto, null]);
        }
      }
    }
  });

  test("los separadores de catálogo siguen siendo espacios", () => {
    expect(
      normalizarItem("COBIJA 300gr MICRO FLECCE 150*220cm PL - REF: 150220"),
    ).toBe("cobija_300g");
    expect(normalizarItem("ate01C4S4–080KIT DE ASEO PARA HOMBRE")).toBe(
      "kit_aseo",
    );
    // Fila real: un "–" en UTF-8 leído como Latin-1 ("â" + U+0080 + U+0093).
    expect(
      normalizarItem(
        "GSF01 - BOTIQUIN MORRAL 3 BOLSILLOS TIPO A \u00e2\u0080\u0093 REGLAMENTARIO - IND",
      ),
    ).toBe("botiquin_tipo_a");
  });
});

describe("revisión 3 de PR #4: la tabla curada es la única regla", () => {
  // Cada texto que alguna de las tres revisiones usó como coincidencia falsa.
  const FALSOS = [
    // Revisión 3.
    "N95 + KIT DE ASEO",
    "KIT DE ASEO X 2000 UNIDADES",
    "KIT DE ASEO HOMBRE + KIT DE ASEO MUJER",
    "Colchonetas 80 x 190 cm x 6 unidades",
    "Colchoneta 80 m x 190 m",
    // Revisión 2.
    "ARROZ 1.500 GR",
    "ARROZ 500 G X 25 BOLSAS",
    "Agua oxigenada 600ml",
    "HARINA DE ARROZ 500 G",
    "KIT DE ASEO INDUSTRIAL PARA PISOS",
    "KIT DE ASEO + BOTIQUIN TIPO A",
    // Revisión 1.
    "500 bultos de arroz de 50 kg",
    "Arroz 500 kg",
    "Arroz x 1500 gr",
    "ARROZ X 1500 GR",
    "Tanque de agua de 600 litros",
    "600 cajas de agua en bolsa 5 L",
    "Manta asfáltica impermeabilizante",
    "Manta geotextil para vía",
    "BOTIQUIN TIPO AMBULANCIA",
    "BOTIQUIN TIPO BRIGADISTA",
    "AGUA BRISA GAS PET 600ML",
    "PACA ARROZ 500gX25u",
    "GSF01- MORRAL PARA BOTIQUIN TIPO A DOTADO",
    // Conceptos sueltos que antes se aceptaban y ya no están en la tabla.
    "Kit de aseo personal para mujer",
    "Botiquín tipo A",
    "Colchoneta 80 x 190 cm",
    "",
  ];

  for (const texto of FALSOS) {
    test(`"${texto}" no tiene referencia ni entra en ninguna banda`, () => {
      expect(normalizarItem(texto)).toBeNull();
      for (const item of ITEMS_REFERENCIA) {
        expect(aceptaDescripcion(item, texto)).toBe(false);
      }
    });
  }

  test("cada entrada de la tabla es su ítem, en los dos caminos", () => {
    let entradas = 0;
    for (const [clave, descripciones] of Object.entries(
      DESCRIPCIONES_POR_ITEM,
    )) {
      for (const descripcion of descripciones) {
        entradas += 1;
        expect(normalizarItem(descripcion)).toBe(clave);
        for (const item of ITEMS_REFERENCIA) {
          expect(aceptaDescripcion(item, descripcion)).toBe(
            item.clave === clave,
          );
        }
      }
    }
    expect(entradas).toBe(TABLA_DESCRIPCIONES.size);
    expect(entradas).toBeGreaterThan(0);
  });

  test("mayúsculas, tildes y signos de la fuente no cambian la entrada", () => {
    expect(normalizarItem("ate01C4S4-080KIT DE ASEO PARA HOMBRE")).toBe(
      "kit_aseo",
    );
    expect(
      normalizarItem("GSF01-BOTIQUIN PORTATIL TIPO A cod: 900507277"),
    ).toBe("botiquin_tipo_a");
    expect(
      normalizarItem("COBIJA 300gr MICRO FLECCE 150*220cm PL - REF: 150220"),
    ).toBe("cobija_300g");
  });

  test("las claves de la tabla son ítems del catálogo y agua no tiene entradas", () => {
    const claves = ITEMS_REFERENCIA.map((item) => item.clave).sort();
    expect(Object.keys(DESCRIPCIONES_POR_ITEM).sort()).toEqual(claves);
    expect(DESCRIPCIONES_POR_ITEM.agua_pet_600ml).toEqual([]);
  });

  // Falla si alguien vuelve a quitar códigos, cantidades o palabras antes de buscar.
  test("propiedad: un token de más, antes o después, quita la coincidencia", () => {
    // El último es ruido de catálogo: un código de línea y un código de producto.
    const extras = [
      "x 6 unidades",
      "n95 +",
      "2000",
      "hombre",
      "gsf02 cod 900000001",
    ];
    for (const descripcion of TABLA_DESCRIPCIONES.keys()) {
      for (const extra of extras) {
        for (const texto of [
          `${descripcion} ${extra}`,
          `${extra} ${descripcion}`,
        ]) {
          expect(normalizarItem(texto)).toBeNull();
          for (const item of ITEMS_REFERENCIA) {
            expect(aceptaDescripcion(item, texto)).toBe(false);
          }
        }
      }
    }
  });
});

describe("revisión 2 de PR #4 (B): una carga vacía no borra referencias", () => {
  test("cargarBandas rechaza un conjunto vacío y las bandas siguen ahí", async () => {
    const antes = await listarBandas();
    expect(antes.length).toBeGreaterThan(0);
    await expect(cargarBandas("prueba-1", [])).rejects.toThrow();
    expect(await listarBandas()).toEqual(antes);
  });
});

describe("revisión de PR #17: unidades abreviadas y controles C1", () => {
  test("ud, uds, und, unds, con o sin punto final, son unidad", () => {
    for (const texto of [
      "ud",
      "Ud.",
      "uds",
      "UDS.",
      "und",
      "Und.",
      "unds",
      "UNDS.",
    ]) {
      expect([texto, normalizarUnidad(texto)]).toEqual([texto, "unidad"]);
    }
  });

  test("un control C1 suelto no es un separador: KIT\\u0085DE no es KIT DE", () => {
    expect(normalizarDescripcion("KIT\u0085DE ASEO")).toBeNull();
    expect(normalizarDescripcion("KIT\u0085DE ASEO")).not.toBe("kit de aseo");
    expect(normalizarItem("GSF01 KIT\u0085DE ASEO HOMBRE")).toBeNull();
    // Los dos controles del guion roto, sin la "â" delante, tampoco.
    expect(
      normalizarDescripcion("TIPO A \u0080\u0093 REGLAMENTARIO"),
    ).toBeNull();
  });
});
