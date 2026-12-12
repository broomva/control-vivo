/**
 * Ítems con precio de referencia y la única regla que decide si un texto es
 * uno de ellos. La misma función (`clasificarItem`) juzga el concepto libre de
 * una asignación y la descripción de cada fila de la fuente pública, así que
 * lo que entra a una banda es exactamente lo que después se compara con ella.
 *
 * La regla solo dice "sí" cuando no queda nada sin explicar:
 *   1. se quita el ruido de catálogo (códigos de línea, cod:, REF:, zona, PL, año);
 *   2. se leen las medidas en el texto, con separador de miles ("1.500 GR" es
 *      1500 g): deben ser exactamente la presentación de la banda;
 *   3. lo que queda son palabras, y todas deben estar en el vocabulario cerrado
 *      del ítem o en la lista corta de palabras neutras. Un número suelto o una
 *      palabra desconocida, y no hay coincidencia;
 *   4. el texto empieza por el sustantivo del ítem ("MORRAL PARA BOTIQUIN"
 *      es un morral);
 *   5. un texto que sirve para dos ítems no es ninguno.
 * Lo demás queda sin referencia: una comparación perdida es aceptable; un
 * SOBRECOSTO falso sobre un precio justo, no. Sin modelos: tablas que se auditan.
 */

/** TVEC - Compras por item, en datos.gov.co. Una fila por ítem de orden. */
export const FUENTE_TVEC_ITEMS = {
  dataset: "3hdv-smhz",
  nombre: "TVEC - Compras por item",
  url: "https://www.datos.gov.co/resource/3hdv-smhz.json",
} as const;

/** TVEC consolidado: una fila por orden, con entidad y departamento. */
export const FUENTE_TVEC_ORDENES = {
  dataset: "rgxm-mmea",
  nombre: "Tienda Virtual del Estado Colombiano - Consolidado",
  url: "https://www.datos.gov.co/resource/rgxm-mmea.json",
} as const;

/** Solo compras desde esta fecha: limita la deriva de precios sin ajustar por inflación. */
export const DESDE_FECHA = "2023-01-01";

export type Medida =
  | { tipo: "gramos"; valor: number }
  | { tipo: "mililitros"; valor: number }
  | { tipo: "dimensiones"; lados: number[] }
  /** Otra unidad (kg, litros, libras…): nunca es la presentación de una banda. */
  | { tipo: "otra"; texto: string };

export interface ItemReferencia {
  clave: string;
  /** Nombre legible y genérico: sin marcas ni razones sociales. */
  nombre: string;
  /** Rubro de la semilla al que suele pertenecer. */
  rubro: string;
  /** Prefiltro SoQL amplio (LIKE). Solo reduce la descarga; decide `clasificarItem`. */
  filtroSoql: string;
  /**
   * `unidad_de_medida` de la fuente → unidad de la banda. Solo unidades que
   * son la misma presentación; las demás filas se guardan pero no forman banda.
   */
  unidades: Readonly<Record<string, string>>;
  /** Verdadero si las medidas del texto, todas, son la presentación de la banda. */
  medidas: (medidas: readonly Medida[]) => boolean;
  /**
   * Descriptores con número que no son la presentación (densidad de una
   * colchoneta, número de elementos de un kit). Se quitan antes de mirar palabras.
   */
  atributos: readonly RegExp[];
  /** Cada grupo debe aparecer: basta una de sus entradas. El primero es el sustantivo, que abre el texto. */
  requeridas: readonly (readonly string[])[];
  /** Vocabulario cerrado del ítem: palabras o frases, sin marcas. */
  vocabulario: readonly string[];
}

/** Palabras que no cambian el bien. Cortas a propósito. */
export const PALABRAS_NEUTRAS: readonly string[] = [
  "de",
  "del",
  "la",
  "las",
  "el",
  "los",
  "en",
  "con",
  "para",
  "por",
  "x",
  "y",
  "e",
  "tipo",
  "unidad",
  "unidades",
  "und",
];

const solo =
  (tipo: "gramos" | "mililitros", valor: number) =>
  (medidas: readonly Medida[]) =>
    medidas.length === 1 &&
    medidas[0].tipo === tipo &&
    medidas[0].valor === valor;

const sinMedidas = (medidas: readonly Medida[]) => medidas.length === 0;

const BOTIQUIN = [
  "botiquin",
  "botiquines",
  "primeros auxilios",
  "portatil",
  "maletin",
  "maleta",
  "morral",
  "lona",
  "gabinete",
  "dotado",
  "dotacion",
  "reglamentario",
  "reglamentaria",
  "de mano",
  "impermeable",
  "ergonomico",
];

export const ITEMS_REFERENCIA: readonly ItemReferencia[] = [
  {
    clave: "agua_pet_600ml",
    nombre: "agua potable en botella PET de 600 ml, sin gas",
    rubro: "AGUA",
    filtroSoql: "upper(item) like '%AGUA%600%'",
    unidades: { Caja: "caja" },
    medidas: solo("mililitros", 600),
    atributos: [],
    requeridas: [["agua"]],
    vocabulario: ["agua", "potable", "pet", "botella", "natural", "sin gas"],
  },
  {
    clave: "arroz_500g",
    nombre: "arroz blanco en bolsa de 500 g",
    rubro: "ALIMENTACION",
    filtroSoql: "upper(item) like '%ARROZ%500%'",
    unidades: { Unidad: "unidad" },
    medidas: solo("gramos", 500),
    atributos: [],
    requeridas: [["arroz"]],
    vocabulario: [
      "arroz",
      "blanco",
      "grano",
      "entero",
      "largo",
      "premium",
      "tradicional",
      "fortificado",
      "bolsa",
    ],
  },
  {
    clave: "colchoneta_190cm",
    nombre: "colchoneta de 80 a 90 × 190 cm",
    rubro: "AYUDA_NO_ALIMENTARIA",
    filtroSoql: "upper(item) like '%COLCHONETA%190%'",
    unidades: { Unidad: "unidad" },
    // 80 o 90 por 190, en cualquier orden, con o sin grosor (hasta 20 cm).
    medidas: (medidas) => {
      if (medidas.length !== 1 || medidas[0].tipo !== "dimensiones") {
        return false;
      }
      const [a, b, grosor] = medidas[0].lados;
      const ancho = a === 190 ? b : a;
      const largo = a === 190 ? a : b;
      return (
        medidas[0].lados.length <= 3 &&
        largo === 190 &&
        (ancho === 80 || ancho === 90) &&
        (grosor === undefined || (grosor >= 5 && grosor <= 20))
      );
    },
    // Densidad de la espuma: "D-30", "D26".
    atributos: [/\bd\s*-?\s*\d{2}\b/g],
    requeridas: [["colchoneta", "colchonetas"]],
    vocabulario: [
      "colchoneta",
      "colchonetas",
      "cremallera en l",
      "cremallera",
      "tela",
      "vinilica",
      "poliester",
      "kodra",
      "espuma",
      "impermeable",
      "sencilla",
      "original",
      "retardante al fuego",
      "funda",
      "inpec",
      "norma icontec",
      "azul",
      "cm",
    ],
  },
  {
    clave: "cobija_300g",
    nombre: "cobija de 300 g",
    rubro: "AYUDA_NO_ALIMENTARIA",
    filtroSoql:
      "upper(item) like '%COBIJA%300%' or upper(item) like '%FRAZADA%300%'",
    unidades: { Unidad: "unidad" },
    // 300 g, y como mucho un tamaño (largo por ancho) que no cambia la banda.
    medidas: (medidas) => {
      const gramos = medidas.filter((m) => m.tipo === "gramos");
      const tamanos = medidas.filter(
        (m) => m.tipo === "dimensiones" && m.lados.length === 2,
      );
      return (
        gramos.length === 1 &&
        gramos[0].tipo === "gramos" &&
        gramos[0].valor === 300 &&
        tamanos.length <= 1 &&
        gramos.length + tamanos.length === medidas.length
      );
    },
    atributos: [],
    requeridas: [["cobija", "cobijas", "frazada", "frazadas"]],
    vocabulario: [
      "cobija",
      "cobijas",
      "frazada",
      "frazadas",
      "micro flecce",
      "micro fleece",
      "flecce",
      "fleece",
      "microfibra",
      "color",
      "azul",
      "gris",
      "doble",
      "sencilla",
      "ovejero",
    ],
  },
  {
    clave: "kit_aseo",
    nombre: "kit de aseo personal (hombre o mujer)",
    rubro: "AYUDA_NO_ALIMENTARIA",
    filtroSoql: "upper(item) like '%KIT DE ASEO%'",
    unidades: { Unidad: "unidad" },
    medidas: sinMedidas,
    // "(14 ELEMENTOS)": cuántas piezas trae el kit.
    atributos: [/\(?\s*\d+\s+elementos\s*\)?/g],
    requeridas: [
      ["kit", "kits"],
      ["aseo", "higiene"],
    ],
    vocabulario: [
      "kit",
      "kits",
      "aseo",
      "higiene",
      "personal",
      "hombre",
      "hombres",
      "mujer",
      "mujeres",
      "caballero",
      "dama",
      "familiar",
      "basico",
      "estandar",
      "esencial",
      "generico",
      "elite",
    ],
  },
  {
    clave: "botiquin_tipo_a",
    nombre: "botiquín de primeros auxilios tipo A",
    rubro: "SALUD",
    filtroSoql: "upper(item) like '%BOTIQUIN%TIPO A%'",
    unidades: { Unidad: "unidad" },
    medidas: sinMedidas,
    atributos: [],
    requeridas: [["botiquin", "botiquines"], ["tipo a"]],
    vocabulario: [...BOTIQUIN, "tipo a"],
  },
  {
    clave: "botiquin_tipo_b",
    nombre: "botiquín de primeros auxilios tipo B",
    rubro: "SALUD",
    filtroSoql: "upper(item) like '%BOTIQUIN%TIPO B%'",
    unidades: { Unidad: "unidad" },
    medidas: sinMedidas,
    atributos: [],
    requeridas: [["botiquin", "botiquines"], ["tipo b"]],
    vocabulario: [...BOTIQUIN, "tipo b"],
  },
];

/** Minúsculas y sin tildes; conserva la puntuación para leer códigos y números. */
function minusculas(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Minúsculas, sin tildes, con números separados de letras: "600ml" → "600 ml". */
export function normalizarTexto(texto: string): string {
  return minusculas(texto)
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Código de línea del catálogo al inicio: "GSF01 -", "gsf 01", "ate01C4S4-080", "C2_EMER_Z1_2", "GS -". */
const CODIGO_INICIAL =
  /^\s*(?:(?:gsf|gfs)\s?\d{1,2}|[a-z]{1,4}\d[a-z0-9_]*(?:-\d+)?|gs(?=\s*-))\s*-*\s*/;
/** Número de ítem del catálogo: "2. ", "AM-EPIE-05-141. ". */
const ORDINAL_INICIAL = /^\s*(?:[a-z]{1,5}-)*\d+(?:-\d+)*\.\s+/;
/** Ruido de catálogo en cualquier parte del texto. */
const RUIDO: readonly RegExp[] = [
  /\b(?:cod|ref)\b\s*:?\s*[a-z0-9-]+/g,
  /-\s*\d{6,}(?!\d)/g,
  /\b\d{8,}\b/g,
  /\b(?:zona|region|z)\s*\d\b/g,
  /\b(?:pl|ppl)\b/g,
  /\(?\b20[0-3]\d\b\)?/g,
  /\b(?:todas las regiones|cobertura a nivel nacional|a nivel nacional|nivel nacional)\b/g,
];

export function quitarRuido(texto: string): string {
  let limpio = minusculas(texto);
  for (let i = 0; i < 3; i += 1) {
    limpio = limpio.replace(CODIGO_INICIAL, "").replace(ORDINAL_INICIAL, "");
  }
  for (const ruido of RUIDO) {
    limpio = limpio.replace(ruido, " ");
  }
  return limpio;
}

/** Un número: "1.500" y "1,500" son mil quinientos; "1,5" y "2;20" son decimales. */
const NUM = String.raw`(?<![\d.,;])(\d{1,3}(?:[.,]\d{3})+(?![\d.,;])|\d+(?:[.,;]\d+)?)`;
const FIN = "(?![a-z0-9])";
const DIMENSIONES = new RegExp(
  String.raw`${NUM}\s*(?:cms?|mts?|m)?\s*[x*]\s*${NUM}(?:\s*(?:cms?|mts?|m)?\s*[x*]\s*${NUM})?\s*(?:cms?|mts?|m)?${FIN}`,
  "g",
);
const MASA = new RegExp(
  String.raw`${NUM}\s*-?\s*(g|gr|grs|gramos?|kg|kgs|kilos?|kilogramos?|lb|lbs|libras?|oz|onzas?|arrobas?)${FIN}`,
  "g",
);
const VOLUMEN = new RegExp(
  String.raw`${NUM}\s*-?\s*(ml|mililitros?|cc|l|lt|lts|litros?|gl|galon|galones)${FIN}`,
  "g",
);

function leerNumero(texto: string): number {
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(texto)) {
    return Number(texto.replace(/[.,]/g, ""));
  }
  return Number(texto.replace(/[,;]/g, "."));
}

/** Lee y quita las medidas del texto. Lo que queda son palabras (y números sueltos). */
export function leerMedidas(texto: string): {
  medidas: Medida[];
  resto: string;
} {
  const medidas: Medida[] = [];
  let resto = texto.replace(
    DIMENSIONES,
    (_t, a: string, b: string, c?: string) => {
      const lados = [a, b, c].filter((l): l is string => l !== undefined);
      medidas.push({ tipo: "dimensiones", lados: lados.map(leerNumero) });
      return " ";
    },
  );
  resto = resto.replace(MASA, (todo: string, n: string, unidad: string) => {
    medidas.push(
      /^(g|gr|grs|gramos?)$/.test(unidad)
        ? { tipo: "gramos", valor: leerNumero(n) }
        : { tipo: "otra", texto: todo.trim() },
    );
    return " ";
  });
  resto = resto.replace(VOLUMEN, (todo: string, n: string, unidad: string) => {
    medidas.push(
      /^(ml|mililitros?|cc)$/.test(unidad)
        ? { tipo: "mililitros", valor: leerNumero(n) }
        : { tipo: "otra", texto: todo.trim() },
    );
    return " ";
  });
  return { medidas, resto };
}

const enPalabras = (frase: string) => frase.split(" ");

/** ¿Las palabras son todas del vocabulario (o neutras) y están las requeridas? */
function palabrasCerradas(item: ItemReferencia, palabras: string[]): boolean {
  if (palabras.some((p) => /\d/.test(p))) {
    return false;
  }
  const entradas = [...item.vocabulario, ...PALABRAS_NEUTRAS]
    .map(enPalabras)
    .sort((x, y) => y.length - x.length);
  // El bien va primero: "MORRAL PARA BOTIQUIN" es un morral, no un botiquín.
  const nucleo = item.requeridas[0].map(enPalabras);
  if (!nucleo.some((n) => n.every((p, k) => palabras[k] === p))) {
    return false;
  }
  const usadas = new Set<string>();
  let i = 0;
  while (i < palabras.length) {
    const entrada = entradas.find((e) =>
      e.every((p, k) => palabras[i + k] === p),
    );
    if (!entrada) {
      return false;
    }
    usadas.add(entrada.join(" "));
    i += entrada.length;
  }
  return item.requeridas.every((grupo) => grupo.some((e) => usadas.has(e)));
}

function coincide(
  item: ItemReferencia,
  medidas: readonly Medida[],
  resto: string,
): boolean {
  if (!item.medidas(medidas)) {
    return false;
  }
  let texto = resto;
  for (const atributo of item.atributos) {
    texto = texto.replace(atributo, " ");
  }
  const palabras = texto
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((p) => p !== "");
  return palabras.length > 0 && palabrasCerradas(item, palabras);
}

/**
 * La regla única. Devuelve la clave del único ítem que explica el texto
 * entero, o null (sin referencia).
 */
export function clasificarItem(texto: string): string | null {
  const { medidas, resto } = leerMedidas(quitarRuido(texto));
  const candidatos = ITEMS_REFERENCIA.filter((item) =>
    coincide(item, medidas, resto),
  );
  return candidatos.length === 1 ? candidatos[0].clave : null;
}

/** Una descripción de la fuente entra a la banda de `item` solo si la regla dice ese ítem. */
export function aceptaDescripcion(
  item: ItemReferencia,
  descripcion: string,
): boolean {
  return clasificarItem(descripcion) === item.clave;
}

/** El concepto libre de una asignación, con la misma regla. Null: sin referencia. */
export function normalizarItem(texto: string): string | null {
  return clasificarItem(texto);
}

const SINONIMOS_UNIDAD: ReadonlyMap<string, string> = new Map([
  ["und", "unidad"],
  ["un", "unidad"],
  ["u", "unidad"],
  ["unidad", "unidad"],
  ["unidades", "unidad"],
  ["caja", "caja"],
  ["cajas", "caja"],
  ["bolsa", "bolsa"],
  ["bolsas", "bolsa"],
]);

/** "Unidades", "UND" → "unidad". Una unidad desconocida devuelve null. */
export function normalizarUnidad(texto: string): string | null {
  return SINONIMOS_UNIDAD.get(normalizarTexto(texto)) ?? null;
}
