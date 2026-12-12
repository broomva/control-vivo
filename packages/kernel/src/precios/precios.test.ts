import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { evaluarPrecio } from "@control-vivo/ontology";
import { conLectura, conTransaccion } from "../db";
import { type BaseDePrueba, prepararBaseDePrueba } from "../pruebas";
import { type BandaACargar, cargarBandas } from "./cargar";
import {
  aceptaDescripcion,
  ITEMS_REFERENCIA,
  normalizarItem,
  normalizarUnidad,
} from "./catalogo";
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
    expect(normalizarItem("Kits de aseo para mujeres")).toBe("kit_aseo");
    // Vocabulario cerrado: palabras de contexto dejan el concepto sin referencia.
    expect(
      normalizarItem("Kits de aseo para familias damnificadas"),
    ).toBeNull();
    expect(normalizarItem("KIT HIGIENE personal")).toBe("kit_aseo");
    expect(normalizarItem("Agua potable botella 600ml")).toBe("agua_pet_600ml");
    expect(normalizarItem("Arroz blanco x 500 g")).toBe("arroz_500g");
    expect(normalizarItem("Colchonetas 90x190")).toBe("colchoneta_190cm");
    expect(normalizarItem("Colchonetas 90x190 para albergue")).toBeNull();
    expect(normalizarItem("Frazadas de 300 gr")).toBe("cobija_300g");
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

describe("revisión de PR #4: hallazgo 1, normalizarItem exige la presentación", () => {
  test("cantidades grandes no caen en la banda de 500 g ni de 600 ml", () => {
    expect(normalizarItem("500 bultos de arroz de 50 kg")).toBeNull();
    expect(normalizarItem("Arroz 500 kg")).toBeNull();
    expect(normalizarItem("Arroz x 1500 gr")).toBeNull();
    expect(normalizarItem("Tanque de agua de 600 litros")).toBeNull();
    expect(normalizarItem("600 cajas de agua en bolsa 5 L")).toBeNull();
  });

  test("manta no es cobija", () => {
    expect(normalizarItem("Manta asfáltica impermeabilizante")).toBeNull();
    expect(normalizarItem("Manta geotextil para vía")).toBeNull();
  });

  test("sin gas es agua; con gas o gasificada no", () => {
    expect(
      normalizarItem("agua potable en botella PET de 600 ml, sin gas"),
    ).toBe("agua_pet_600ml");
    expect(normalizarItem("Agua gasificada 600 ml")).toBeNull();
    expect(normalizarItem("Agua con gas 600 ml")).toBeNull();
  });

  test("con la presentación junto a la cantidad sí hay referencia", () => {
    expect(normalizarItem("Arroz blanco bolsa 500 gramos")).toBe("arroz_500g");
    expect(normalizarItem("Arroz x500gr")).toBe("arroz_500g");
    expect(normalizarItem("Cobija 300 g")).toBe("cobija_300g");
    expect(normalizarItem("Cobija 300 g para albergue")).toBeNull();
    expect(normalizarItem("Colchoneta 80 x 190 cm")).toBe("colchoneta_190cm");
    // Sin medidas no se sabe qué colchoneta o cobija es: sin referencia.
    expect(normalizarItem("Colchonetas para albergue")).toBeNull();
    expect(normalizarItem("Frazadas para albergue")).toBeNull();
  });
});

describe("revisión de PR #4: hallazgo 2, solo unidades comparables y descripciones exactas", () => {
  const item = (clave: string) => {
    const encontrado = ITEMS_REFERENCIA.find((i) => i.clave === clave);
    if (!encontrado) {
      throw new Error(clave);
    }
    return encontrado;
  };

  test("agua solo por caja y arroz solo por unidad", () => {
    expect(item("agua_pet_600ml").unidades).toEqual({ Caja: "caja" });
    expect(item("arroz_500g").unidades).toEqual({ Unidad: "unidad" });
  });

  test("descripciones de la fuente que el LIKE dejaba pasar", () => {
    expect(aceptaDescripcion(item("arroz_500g"), "ARROZ X 1500 GR")).toBe(
      false,
    );
    expect(aceptaDescripcion(item("arroz_500g"), "ARROZ X 2500 GR")).toBe(
      false,
    );
    expect(
      aceptaDescripcion(item("arroz_500g"), "ARROZ 500 BULTOS GRANO ENTERO"),
    ).toBe(false);
    expect(aceptaDescripcion(item("cobija_300g"), "COBIJA 1300GR")).toBe(false);
    expect(
      aceptaDescripcion(item("cobija_300g"), "COBIJA 150X300 COLOR GRIS"),
    ).toBe(false);
    expect(
      aceptaDescripcion(item("botiquin_tipo_a"), "BOTIQUIN TIPO AMBULANCIA"),
    ).toBe(false);
    expect(
      aceptaDescripcion(item("agua_pet_600ml"), "AGUA BRISA GAS PET 600ML"),
    ).toBe(false);
  });

  test("descripciones reales que sí corresponden", () => {
    // Una marca no está en el vocabulario cerrado (no se copian nombres de la fuente).
    expect(aceptaDescripcion(item("arroz_500g"), "Arroz DIANA x500gr")).toBe(
      false,
    );
    expect(aceptaDescripcion(item("arroz_500g"), "Arroz blanco x500gr")).toBe(
      true,
    );
    expect(
      aceptaDescripcion(item("arroz_500g"), "2. Arroz - Bolsa : 500 - Gramos"),
    ).toBe(true);
    expect(
      aceptaDescripcion(item("agua_pet_600ml"), "AGUA SIN GAS PET 600ML"),
    ).toBe(true);
    expect(
      aceptaDescripcion(
        item("cobija_300g"),
        "COBIJA 300gr MICRO FLECCE 150*220cm - PL",
      ),
    ).toBe(true);
    expect(
      aceptaDescripcion(
        item("colchoneta_190cm"),
        "COLCHONETA CREMALLERA EN L - 80*190*13cm - ZONA 2 - PL",
      ),
    ).toBe(true);
    expect(
      aceptaDescripcion(
        item("botiquin_tipo_a"),
        "GSF01-BOTIQUIN DE PRIMEROS AUXILIOS TIPO A-MALETIN",
      ),
    ).toBe(true);
    expect(
      aceptaDescripcion(item("botiquin_tipo_b"), "Botiquin tipo B en maletin"),
    ).toBe(true);
    expect(
      aceptaDescripcion(item("kit_aseo"), "KIT DE ASEO HOMBRE BASICO PL"),
    ).toBe(true);
  });
});

describe("revisión de PR #4: hallazgo 3, normalizarUnidad no lee el prototipo", () => {
  test("constructor y toString no son unidades", () => {
    expect(normalizarUnidad("constructor")).toBeNull();
    expect(normalizarUnidad("toString")).toBeNull();
    expect(normalizarUnidad("__proto__")).toBeNull();
  });
});

describe("revisión de PR #4: filas reales que el LIKE dejaba entrar en las bandas", () => {
  const item = (clave: string) => {
    const encontrado = ITEMS_REFERENCIA.find((i) => i.clave === clave);
    if (!encontrado) {
      throw new Error(clave);
    }
    return encontrado;
  };

  test("arroz: bolsas de 5 000 g y pacas de 25 bolsas no son 500 g", () => {
    const arroz = item("arroz_500g");
    expect(aceptaDescripcion(arroz, "ARROZ X 5000 GR")).toBe(false);
    expect(aceptaDescripcion(arroz, "ARROZ PLATINO 2500G")).toBe(false);
    expect(aceptaDescripcion(arroz, "PACA ARROZ 500gX25u")).toBe(false);
    expect(aceptaDescripcion(arroz, "PACA ARROZ 500 g x 25 u")).toBe(false);
    expect(aceptaDescripcion(arroz, "ARROZ 500 G X 25 UND")).toBe(false);
  });

  test("botiquín tipo brigadista no es tipo B", () => {
    expect(
      aceptaDescripcion(item("botiquin_tipo_b"), "BOTIQUIN TIPO BRIGADISTA"),
    ).toBe(false);
  });

  test("colchonetas: solo 80 o 90 de ancho, en cualquier orden", () => {
    const colchoneta = item("colchoneta_190cm");
    expect(aceptaDescripcion(colchoneta, "COLCHONETA 70x190x13cm PL")).toBe(
      false,
    );
    expect(aceptaDescripcion(colchoneta, "COLCHONETA 120X190X14 CM")).toBe(
      false,
    );
    expect(
      aceptaDescripcion(colchoneta, "COLCHONETA IMPERMEABLE 190 X 90 CM"),
    ).toBe(true);
    expect(
      aceptaDescripcion(colchoneta, "COLCHONETA 190 CM X 90 CM X 10 CM"),
    ).toBe(true);
  });
});

describe("revisión 2 de PR #4 (A): solo palabras conocidas, en los dos caminos", () => {
  const RECHAZADOS = [
    "ARROZ 1.500 GR",
    "ARROZ 500 G X 25 BOLSAS",
    "Agua oxigenada 600ml",
    "HARINA DE ARROZ 500 G",
    "KIT DE ASEO INDUSTRIAL PARA PISOS",
    "KIT DE ASEO + BOTIQUIN TIPO A",
    // Un accesorio "para" el bien no es el bien: el sustantivo va primero.
    "GSF01- MORRAL PARA BOTIQUIN TIPO A DOTADO",
    "Funda para colchoneta 80 x 190 cm",
  ];

  for (const texto of RECHAZADOS) {
    test(`"${texto}" no tiene referencia ni entra en ninguna banda`, () => {
      expect(normalizarItem(texto)).toBeNull();
      for (const item of ITEMS_REFERENCIA) {
        expect(aceptaDescripcion(item, texto)).toBe(false);
      }
    });
  }

  // Conceptos y descripciones reales que sí corresponden a una banda.
  const ACEPTADOS: [string, string][] = [
    ["Agua potable botella 600ml", "agua_pet_600ml"],
    ["AGUA SIN GAS PET 600ML", "agua_pet_600ml"],
    ["Arroz blanco x 500 g", "arroz_500g"],
    ["ahu01 - 2. Arroz - Bolsa : 500 - Gramos", "arroz_500g"],
    ["GSF01- ARROZ PREMIUM X 500 GR", "arroz_500g"],
    ["Colchoneta 80 x 190 cm", "colchoneta_190cm"],
    [
      "GSF01 - COLCHONETA VINILICA ORIGINAL D-30 CREMALLERA EN L - 80x190x14cm ZONA 1 PL - 2024 TIPO INPEC",
      "colchoneta_190cm",
    ],
    ["GSF01- COLCHONETA 190 CM X 90 CM X 10 CM", "colchoneta_190cm"],
    ["Cobija 300 g", "cobija_300g"],
    ["COBIJA 300gr MICRO FLECCE 150*220cm PL - REF: 150220", "cobija_300g"],
    ["Kit de aseo personal para mujer", "kit_aseo"],
    ["ate01C4S4-080KIT DE ASEO PARA HOMBRE", "kit_aseo"],
    [
      "GSF01 - KIT DE ASEO HOMBRE BASICO PL - 2025 (14 ELEMENTOS) REF:7281920201",
      "kit_aseo",
    ],
    ["Botiquín tipo A", "botiquin_tipo_a"],
    ["GSF01-BOTIQUIN PORTATIL TIPO A cod: 900507277", "botiquin_tipo_a"],
    ["C2_EMER_Z1_4 Botiquin tipo B en maletin", "botiquin_tipo_b"],
  ];

  for (const [texto, clave] of ACEPTADOS) {
    test(`"${texto}" es ${clave} en los dos caminos`, () => {
      expect(normalizarItem(texto)).toBe(clave);
      for (const item of ITEMS_REFERENCIA) {
        expect(aceptaDescripcion(item, texto)).toBe(item.clave === clave);
      }
    });
  }

  test("propiedad: una palabra desconocida al final quita la coincidencia", () => {
    for (const [texto] of ACEPTADOS) {
      for (const extra of ["zorbex", "industrial", "oxigenada", "25"]) {
        const conExtra = `${texto} ${extra}`;
        expect(normalizarItem(conExtra)).toBeNull();
        for (const item of ITEMS_REFERENCIA) {
          expect(aceptaDescripcion(item, conExtra)).toBe(false);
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
