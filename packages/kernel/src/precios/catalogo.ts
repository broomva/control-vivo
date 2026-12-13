/**
 * Ítems con precio de referencia y la única regla que decide si un texto es
 * uno de ellos: después de una normalización fija que no quita nada
 * (minúsculas, sin tildes, cada tramo de caracteres no alfanuméricos a un
 * espacio, sin espacios en los extremos), el texto entero debe ser
 * literalmente una entrada de la tabla curada de `descripciones.ts`.
 *
 * La misma búsqueda juzga el concepto libre de una asignación y la
 * descripción de cada fila de la fuente pública, así que lo que entra a una
 * banda es exactamente lo que después se compara con ella. Sin quitar códigos,
 * años, palabras vacías ni medidas: lo que no está en la tabla queda sin
 * referencia. Una comparación perdida es aceptable; un SOBRECOSTO falso sobre
 * un precio justo, no.
 */
import { DESCRIPCIONES_POR_ITEM } from "./descripciones";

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

export interface ItemReferencia {
  clave: string;
  /** Nombre legible y genérico: sin marcas ni razones sociales. */
  nombre: string;
  /** Rubro de la semilla al que suele pertenecer. */
  rubro: string;
  /** Prefiltro SoQL amplio (LIKE). Solo reduce la descarga; decide la tabla. */
  filtroSoql: string;
  /**
   * `unidad_de_medida` de la fuente → unidad de la banda. Solo unidades que
   * son la misma presentación; las demás filas se guardan pero no forman banda.
   */
  unidades: Readonly<Record<string, string>>;
}

const UNIDAD = { Unidad: "unidad" } as const;

export const ITEMS_REFERENCIA: readonly ItemReferencia[] = [
  {
    clave: "agua_pet_600ml",
    nombre: "agua potable en botella PET de 600 ml, sin gas",
    rubro: "AGUA",
    filtroSoql: "upper(item) like '%AGUA%600%'",
    unidades: { Caja: "caja" },
  },
  {
    clave: "arroz_500g",
    nombre: "arroz en bolsa de 500 g",
    rubro: "ALIMENTACION",
    filtroSoql: "upper(item) like '%ARROZ%500%'",
    unidades: UNIDAD,
  },
  {
    clave: "colchoneta_190cm",
    nombre: "colchoneta sencilla de 80 o 90 × 190 cm",
    rubro: "AYUDA_NO_ALIMENTARIA",
    filtroSoql: "upper(item) like '%COLCHONETA%190%'",
    unidades: UNIDAD,
  },
  {
    clave: "cobija_300g",
    nombre: "cobija micro fleece de 300 g, sencilla",
    rubro: "AYUDA_NO_ALIMENTARIA",
    filtroSoql:
      "upper(item) like '%COBIJA%300%' or upper(item) like '%FRAZADA%300%'",
    unidades: UNIDAD,
  },
  {
    clave: "kit_aseo",
    nombre: "kit de aseo personal (hombre o mujer)",
    rubro: "AYUDA_NO_ALIMENTARIA",
    filtroSoql: "upper(item) like '%KIT DE ASEO%'",
    unidades: UNIDAD,
  },
  {
    clave: "botiquin_tipo_a",
    nombre: "botiquín de primeros auxilios tipo A",
    rubro: "SALUD",
    filtroSoql: "upper(item) like '%BOTIQUIN%TIPO A%'",
    unidades: UNIDAD,
  },
  {
    clave: "botiquin_tipo_b",
    nombre: "botiquín de primeros auxilios tipo B",
    rubro: "SALUD",
    filtroSoql: "upper(item) like '%BOTIQUIN%TIPO B%'",
    unidades: UNIDAD,
  },
];

/**
 * Separadores de catálogo: se vuelven un espacio. Todo otro signo (+, ×, ½,
 * ², %, °…) dice algo del bien, y volverlo espacio juntaría dos descripciones
 * distintas en una misma clave: el texto queda sin referencia.
 */
const SIGNO_CON_SENTIDO = /[^a-z0-9\s\-\u2010-\u2015_.,:;/*()"'#]/;
/**
 * La única secuencia rota que se vio en la fuente: un "–" en UTF-8 leído como
 * Latin-1 ("â" + U+0080 + U+0093). Sus dos controles se vuelven separador y la
 * "â" queda, como en la tabla. Ningún otro control C1 se acepta.
 */
const GUION_ROTO = /\u00e2\u0080\u0093/g;
/** Coma o punto decimal, o fracción: "9,5", "1.500", "1/2" no son "9 5". */
const NUMERO_PARTIDO = /\d[.,/]\d/;

/**
 * Minúsculas, sin tildes, cada tramo de separadores a un espacio, sin bordes.
 * No quita nada más. Null si el texto trae un signo con sentido.
 */
export function normalizarDescripcion(texto: string): string | null {
  const minusculas = texto
    .replace(GUION_ROTO, "\u00e2 ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (SIGNO_CON_SENTIDO.test(minusculas) || NUMERO_PARTIDO.test(minusculas)) {
    return null;
  }
  return minusculas.replace(/[^a-z0-9]+/g, " ").trim();
}

function construirTabla(): ReadonlyMap<string, string> {
  const claves = new Set(ITEMS_REFERENCIA.map((item) => item.clave));
  const tabla = new Map<string, string>();
  for (const [clave, descripciones] of Object.entries(DESCRIPCIONES_POR_ITEM)) {
    if (!claves.has(clave)) {
      throw new Error(
        `Ítem desconocido en la tabla de descripciones: ${clave}`,
      );
    }
    for (const descripcion of descripciones) {
      if (normalizarDescripcion(descripcion) !== descripcion) {
        throw new Error(`Descripción sin normalizar: «${descripcion}»`);
      }
      if (tabla.has(descripcion)) {
        throw new Error(`Descripción repetida: «${descripcion}»`);
      }
      tabla.set(descripcion, clave);
    }
  }
  return tabla;
}

/** Descripción normalizada → clave de ítem. */
export const TABLA_DESCRIPCIONES: ReadonlyMap<string, string> =
  construirTabla();

/** La regla única: la clave si el texto entero está en la tabla; si no, null (sin referencia). */
export function clasificarItem(texto: string): string | null {
  const descripcion = normalizarDescripcion(texto);
  return descripcion === null
    ? null
    : (TABLA_DESCRIPCIONES.get(descripcion) ?? null);
}

/** Una descripción de la fuente entra a la banda de `item` solo si la tabla dice ese ítem. */
export function aceptaDescripcion(
  item: ItemReferencia,
  descripcion: string,
): boolean {
  return clasificarItem(descripcion) === item.clave;
}

/** El concepto libre de una asignación, con la misma búsqueda. Null: sin referencia. */
export function normalizarItem(texto: string): string | null {
  return clasificarItem(texto);
}

const SINONIMOS_UNIDAD: ReadonlyMap<string, string> = new Map([
  ["und", "unidad"],
  ["unds", "unidad"],
  ["ud", "unidad"],
  ["uds", "unidad"],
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
  return SINONIMOS_UNIDAD.get(normalizarDescripcion(texto) ?? "") ?? null;
}
