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
  /**
   * Prefiltro SoQL amplio sobre la columna `item` de la fuente. Lo exacto lo
   * decide después `aceptaDescripcion`, con las mismas reglas que el concepto.
   */
  filtroSoql: string;
  /**
   * `unidad_de_medida` de la fuente → unidad de la banda. Solo unidades que
   * son la misma presentación; las demás filas se guardan pero no forman banda.
   */
  unidades: Readonly<Record<string, string>>;
  /** Sobre el texto normalizado: todas deben coincidir. */
  reconoce: readonly RegExp[];
  /** Sobre el texto normalizado: si alguna coincide, no es este ítem. */
  excluye: readonly RegExp[];
}

/** "500 g", "500 gr", "500 grs", "500 gramos", con la cantidad pegada a la unidad. */
const gramos = (cantidad: number) =>
  new RegExp(`\\b${cantidad} (g|gr|grs|gramos)\\b`);

export const ITEMS_REFERENCIA: readonly ItemReferencia[] = [
  {
    clave: "agua_pet_600ml",
    nombre: "agua potable en botella PET de 600 ml, sin gas",
    rubro: "AGUA",
    filtroSoql: "upper(item) like '%AGUA%600%'",
    unidades: { Caja: "caja" },
    reconoce: [/\bagua\b/, /\b600 (ml|mililitros|cc)\b/],
    excluye: [
      /\bcon gas\b/,
      /\bgasificada\b/,
      /(?<!\bsin )\bgas\b/,
      /\bextintor\b/,
      /\bdestilada\b/,
      /\bbolsas?\b/,
    ],
  },
  {
    clave: "arroz_500g",
    nombre: "arroz blanco en bolsa de 500 g",
    rubro: "ALIMENTACION",
    filtroSoql: "upper(item) like '%ARROZ%500%'",
    unidades: { Unidad: "unidad" },
    reconoce: [/\barroz\b/, gramos(500)],
    // Pacas de 25 bolsas: el precio es por paca, no por bolsa.
    excluye: [
      /\bchocolate\b/,
      /\bkg\b/,
      /\bpacas?\b/,
      /\bx \d+ (u|und|unds|unidades)\b/,
    ],
  },
  {
    clave: "colchoneta_190cm",
    nombre: "colchoneta de 80 a 90 × 190 cm",
    rubro: "AYUDA_NO_ALIMENTARIA",
    filtroSoql: "upper(item) like '%COLCHONETA%190%'",
    unidades: { Unidad: "unidad" },
    // 80 o 90 de ancho por 190, en cualquier orden: "80x190", "190 cm x 90 cm".
    reconoce: [
      /\bcolchonetas?\b/,
      /\b((80|90) (cm )?(x )?190|190 (cm )?(x )?(80|90))\b/,
    ],
    excluye: [/\byoga\b/],
  },
  {
    clave: "cobija_300g",
    nombre: "cobija de 300 g",
    rubro: "AYUDA_NO_ALIMENTARIA",
    filtroSoql:
      "upper(item) like '%COBIJA%300%' or upper(item) like '%FRAZADA%300%'",
    unidades: { Unidad: "unidad" },
    reconoce: [/\b(cobijas?|frazadas?)\b/, gramos(300)],
    excluye: [/\btermicas?\b/],
  },
  {
    clave: "kit_aseo",
    nombre: "kit de aseo personal (hombre o mujer)",
    rubro: "AYUDA_NO_ALIMENTARIA",
    filtroSoql: "upper(item) like '%KIT DE ASEO%'",
    unidades: { Unidad: "unidad" },
    reconoce: [/\bkits?\b/, /\b(aseo|higiene|higienico)\b/],
    excluye: [],
  },
  {
    clave: "botiquin_tipo_a",
    nombre: "botiquín de primeros auxilios tipo A",
    rubro: "SALUD",
    filtroSoql: "upper(item) like '%BOTIQUIN%TIPO A%'",
    unidades: { Unidad: "unidad" },
    reconoce: [/\bbotiquin(es)?\b/, /\btipo a\b/],
    excluye: [/\btipo b\b/],
  },
  {
    clave: "botiquin_tipo_b",
    nombre: "botiquín de primeros auxilios tipo B",
    rubro: "SALUD",
    filtroSoql: "upper(item) like '%BOTIQUIN%TIPO B%'",
    unidades: { Unidad: "unidad" },
    reconoce: [/\bbotiquin(es)?\b/, /\btipo b\b/],
    excluye: [/\btipo a\b/],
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

function coincideNormal(item: ItemReferencia, normal: string): boolean {
  return (
    item.reconoce.every((regla) => regla.test(normal)) &&
    !item.excluye.some((regla) => regla.test(normal))
  );
}

/**
 * Decide si una descripción de la fuente es de verdad este ítem. Corre después
 * del prefiltro SoQL, que solo usa LIKE y deja pasar "1500 GR" o "TIPO AMBULANCIA".
 */
export function aceptaDescripcion(
  item: ItemReferencia,
  descripcion: string,
): boolean {
  return coincideNormal(item, normalizarTexto(descripcion));
}

/**
 * Lleva el concepto libre de una asignación a la clave de un ítem con
 * referencia, con las mismas reglas que filtran la fuente. Un texto que no se
 * reconoce devuelve null: sin referencia, el precio no se juzga.
 */
export function normalizarItem(texto: string): string | null {
  const normal = normalizarTexto(texto);
  if (normal === "") {
    return null;
  }
  const candidatos = ITEMS_REFERENCIA.filter((item) =>
    coincideNormal(item, normal),
  );
  // Dos ítems a la vez es ambiguo: mejor sin referencia que una comparación falsa.
  return candidatos.length === 1 ? candidatos[0].clave : null;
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
