/**
 * Ítems con precio de referencia. Cada uno dice cómo se busca en la fuente
 * pública (un filtro SoQL sobre la descripción del ítem), qué unidades de la
 * fuente forman banda y con qué palabras se reconoce en el concepto libre de
 * una asignación. Sin modelos: una tabla explícita que se puede auditar.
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

export interface ItemReferencia {
  clave: string;
  /** Nombre legible y genérico: sin marcas ni razones sociales. */
  nombre: string;
  /** Rubro de la semilla al que suele pertenecer. */
  rubro: string;
  /** Condición SoQL sobre la columna `item` de la fuente. */
  filtroSoql: string;
  /** `unidad_de_medida` de la fuente → unidad de la banda. Las demás no forman banda. */
  unidades: Record<string, string>;
  /** Todos los grupos deben aparecer en el concepto; basta una palabra por grupo. */
  palabras: string[][];
  /** Si aparece alguna, el concepto no es este ítem. */
  excluir?: string[];
}

export const ITEMS_REFERENCIA: readonly ItemReferencia[] = [
  {
    clave: "agua_pet_600ml",
    nombre: "agua potable en botella PET de 600 ml, sin gas",
    rubro: "AGUA",
    filtroSoql:
      "upper(item) like '%AGUA%PET%600%' and upper(item) not like '%GAS%'",
    unidades: { Caja: "caja", Unidad: "unidad" },
    palabras: [["agua"], ["600"]],
    excluir: ["gas", "extintor", "destilada"],
  },
  {
    clave: "arroz_500g",
    nombre: "arroz blanco en bolsa de 500 g",
    rubro: "ALIMENTACION",
    filtroSoql:
      "upper(item) like '%ARROZ%' and (upper(item) like '%500%GR%' or upper(item) like '%500 G%' or upper(item) like '%500G%') and upper(item) not like '%CHOCOLATE%'",
    unidades: { Unidad: "unidad", Bolsa: "bolsa" },
    palabras: [["arroz"], ["500"]],
    excluir: ["chocolate"],
  },
  {
    clave: "colchoneta_190cm",
    nombre: "colchoneta de 80 a 90 × 190 cm",
    rubro: "AYUDA_NO_ALIMENTARIA",
    filtroSoql:
      "upper(item) like '%COLCHONETA%' and upper(item) like '%190%' and upper(item) not like '%YOGA%'",
    unidades: { Unidad: "unidad" },
    palabras: [["colchoneta", "colchonetas"]],
    excluir: ["yoga"],
  },
  {
    clave: "cobija_300g",
    nombre: "cobija de 300 g",
    rubro: "AYUDA_NO_ALIMENTARIA",
    filtroSoql: "upper(item) like '%COBIJA%' and upper(item) like '%300%GR%'",
    unidades: { Unidad: "unidad" },
    palabras: [["cobija", "cobijas", "frazada", "frazadas", "manta", "mantas"]],
    excluir: ["termica", "termicas"],
  },
  {
    clave: "kit_aseo",
    nombre: "kit de aseo personal (hombre o mujer)",
    rubro: "AYUDA_NO_ALIMENTARIA",
    filtroSoql: "upper(item) like '%KIT DE ASEO%'",
    unidades: { Unidad: "unidad" },
    palabras: [
      ["kit", "kits"],
      ["aseo", "higiene", "higienico"],
    ],
  },
  {
    clave: "botiquin_tipo_a",
    nombre: "botiquín de primeros auxilios tipo A",
    rubro: "SALUD",
    filtroSoql: "upper(item) like '%BOTIQUIN%TIPO A%'",
    unidades: { Unidad: "unidad" },
    palabras: [["botiquin", "botiquines"], ["tipo a"]],
  },
  {
    clave: "botiquin_tipo_b",
    nombre: "botiquín de primeros auxilios tipo B",
    rubro: "SALUD",
    filtroSoql: "upper(item) like '%BOTIQUIN%TIPO B%'",
    unidades: { Unidad: "unidad" },
    palabras: [["botiquin", "botiquines"], ["tipo b"]],
  },
];

/** Minúsculas, sin tildes, con números separados de letras: "600ml" → "600 ml". */
export function normalizarTexto(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function contiene(textoNormal: string, palabra: string): boolean {
  return ` ${textoNormal} `.includes(` ${normalizarTexto(palabra)} `);
}

/**
 * Lleva el concepto libre de una asignación a la clave de un ítem con
 * referencia. Un texto que no se reconoce devuelve null: sin referencia, el
 * precio no se juzga.
 */
export function normalizarItem(texto: string): string | null {
  const normal = normalizarTexto(texto);
  if (normal === "") {
    return null;
  }
  const candidatos = ITEMS_REFERENCIA.filter(
    (item) =>
      item.palabras.every((grupo) => grupo.some((p) => contiene(normal, p))) &&
      !(item.excluir ?? []).some((p) => contiene(normal, p)),
  );
  // Dos ítems a la vez es ambiguo: mejor sin referencia que una comparación falsa.
  return candidatos.length === 1 ? candidatos[0].clave : null;
}

const SINONIMOS_UNIDAD: Record<string, string> = {
  und: "unidad",
  un: "unidad",
  u: "unidad",
  unidad: "unidad",
  unidades: "unidad",
  caja: "caja",
  cajas: "caja",
  bolsa: "bolsa",
  bolsas: "bolsa",
};

/** "Unidades", "UND" → "unidad". Una unidad desconocida devuelve null. */
export function normalizarUnidad(texto: string): string | null {
  return SINONIMOS_UNIDAD[normalizarTexto(texto)] ?? null;
}
