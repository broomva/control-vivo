import {
  DIVIPOLA,
  digitoVerificacionNit,
  esMunicipioValido,
  type MunicipioDivipola,
  municipioPorCodigo,
} from "@control-vivo/ontology";

export const FECHA_SISMO = "2026-08-10";
export const MAX_OBJETO_CHARS = 280;
export const TOP_ENTIDADES_FLUJO = 14;

export const FILTRO_CORE =
  "fecha_de_firma >= '2026-08-10T00:00:00' AND (" +
  "upper(objeto_del_contrato) like '%TERREMOTO%' OR upper(objeto_del_contrato) like '%SISMO%' OR " +
  "upper(descripcion_del_proceso) like '%TERREMOTO%' OR upper(descripcion_del_proceso) like '%SISMO%')";

export interface ContratoCrudo {
  id_contrato: string;
  urlproceso?: string | { url?: string } | null;
  fecha_de_firma?: string | null;
  nombre_entidad?: string | null;
  nit_entidad?: string | null;
  orden?: string | null;
  departamento?: string | null;
  ciudad?: string | null;
  tipodocproveedor?: string | null;
  documento_proveedor?: string | null;
  proveedor_adjudicado?: string | null;
  codigo_proveedor?: string | null;
  modalidad_de_contratacion?: string | null;
  justificacion_modalidad_de?: string | null;
  tipo_de_contrato?: string | null;
  codigo_de_categoria_principal?: string | null;
  objeto_del_contrato?: string | null;
  valor_del_contrato?: string | number | null;
  valor_facturado?: string | number | null;
  valor_pagado?: string | number | null;
  presupuesto_general_de_la_nacion_pgn?: string | number | null;
  sistema_general_de_participaciones?: string | number | null;
  sistema_general_de_regal_as?: string | number | null;
  recursos_propios_alcald_as_gobernaciones_y_resguardos_ind_genas_?:
    | string
    | number
    | null;
  recursos_de_credito?: string | number | null;
  recursos_propios?: string | number | null;
}

export interface ProveedorSecopCrudo {
  codigo?: string | null;
  nit?: string | null;
  fecha_creacion?: string | null;
  codigo_categoria_principal?: string | null;
  descripcion_categoria_principal?: string | null;
  esta_activa?: string | null;
}

export interface RegistroRuesCrudo {
  numero_identificacion?: string | null;
  nit?: string | null;
  digito_verificacion?: string | null;
  fecha_matricula?: string | null;
  cod_ciiu_act_econ_pri?: string | null;
  estado_matricula?: string | null;
  ultimo_ano_renovado?: string | null;
  organizacion_juridica?: string | null;
}

export interface SancionCruda {
  documento_contratista?: string | null;
  nombre_entidad?: string | null;
  numero_de_resolucion?: string | null;
  valor_sancion?: string | number | null;
  fecha_de_firmeza?: string | null;
}

export interface FuenteMeta {
  id: string;
  nombre: string;
  publicador: string;
  url: string;
  filas: number;
}

export interface ContratoInstantanea {
  id: string;
  url: string | null;
  firmadoEn: string;
  entidad: {
    nit: string;
    nombre: string;
    orden: string;
    departamento: string;
    municipio: string;
    divipola: string;
  };
  proveedor: {
    tipo: "juridica" | "natural" | "otro";
    id: string;
    nombre: string | null;
  };
  modalidad: string;
  justificacion: string;
  tipoContrato: string;
  unspsc: string;
  objeto: string | null;
  valorCop: string;
  facturadoCop: string;
  pagadoCop: string;
  fuentes: {
    pgn: string;
    sgp: string;
    sgr: string;
    propiosTerritoriales: string;
    credito: string;
    propios: string;
  };
}

export type CodigoSenalProveedor =
  | "REGISTRO_SECOP_POSTERIOR"
  | "EMPRESA_RECIENTE"
  | "MATRICULA_NO_ACTIVA"
  | "SIN_RENOVAR"
  | "SIN_REGISTRO_ABIERTO"
  | "SANCION_PREVIA"
  | "ACTIVIDAD_DISTINTA";

export interface SenalProveedor {
  codigo: CodigoSenalProveedor;
  detalle: string;
}

export interface ProveedorInstantanea {
  nit: string;
  nombre: string;
  contratos: number;
  valorCop: string;
  pagadoCop: string;
  secopRegistradoEn: string | null;
  ruesMatriculadoEn: string | null;
  ciiu: string | null;
  estadoMatricula: string | null;
  ultimoAnoRenovado: number | null;
  senales: SenalProveedor[];
}

export interface TerritorioInstantanea {
  divipola: string;
  municipio: string;
  departamento: string;
  contratos: number;
  valorCop: string;
  pagadoCop: string;
  entidades: number;
  proveedores: number;
}

export type CapaFlujo =
  | "fuente"
  | "orden"
  | "entidad"
  | "modalidad"
  | "tipo"
  | "estado";

export interface NodoFlujo {
  id: string;
  capa: CapaFlujo;
  etiqueta: string;
  valorCop: string;
}

export interface EnlaceFlujo {
  origen: string;
  destino: string;
  valorCop: string;
  contratos: number;
}

export interface FlujoInstantanea {
  capas: CapaFlujo[];
  nodos: NodoFlujo[];
  enlaces: EnlaceFlujo[];
}

export interface SemanaInstantanea {
  semana: string;
  inicio: string;
  fin: string;
  contratos: number;
  valorCop: string;
  facturadoCop: string;
  pagadoCop: string;
}

export interface MetaInstantanea {
  extraidoEn: string;
  corteDatos: string;
  filtro: string;
  fuentes: FuenteMeta[];
  totales: {
    contratos: number;
    valorCop: string;
    pagadoCop: string;
    facturadoCop: string;
    entidades: number;
    proveedoresJuridicos: number;
    contratosPersonaNatural: number;
    municipios: number;
  };
  advertencias: string[];
}

export interface InstantaneaSismo {
  meta: MetaInstantanea;
  contratos: ContratoInstantanea[];
  proveedores: ProveedorInstantanea[];
  territorio: TerritorioInstantanea[];
  flujo: FlujoInstantanea;
  semanas: SemanaInstantanea[];
}

/** Redondea un decimal no negativo a pesos enteros (mitad hacia arriba), sin flotantes. */
export function pesosDesdeDecimal(
  valor: string | number | null | undefined,
): bigint {
  if (valor === null || valor === undefined) return 0n;
  const texto = String(valor).trim();
  if (!texto) return 0n;
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(texto);
  if (!m) return 0n;
  if (m[1] === "-") return 0n;

  const entero = m[2];
  const frac = m[3] ?? "";
  const exp = m[4] ? Number.parseInt(m[4], 10) : 0;

  const digitos = entero + frac;
  const posDecimal = entero.length + exp;

  if (posDecimal <= 0) {
    const cerosIzq = -posDecimal;
    if (cerosIzq === 0 && digitos.length > 0 && Number(digitos[0]) >= 5) {
      return 1n;
    }
    return 0n;
  }
  if (posDecimal >= digitos.length) {
    return BigInt(digitos + "0".repeat(posDecimal - digitos.length));
  }

  const parteEntera = BigInt(digitos.slice(0, posDecimal));
  const primerDecimal = Number(digitos[posDecimal]);
  return primerDecimal >= 5 ? parteEntera + 1n : parteEntera;
}

function normalizarClaveTexto(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

const DIVIPOLA_POR_PAR = new Map<string, MunicipioDivipola>(
  DIVIPOLA.map((m) => [
    `${normalizarClaveTexto(m.departamento)}|${normalizarClaveTexto(m.municipio)}`,
    m,
  ]),
);

const DIVIPOLA_POR_DPTO = new Map<string, MunicipioDivipola[]>();
for (const m of DIVIPOLA) {
  const k = normalizarClaveTexto(m.departamento);
  DIVIPOLA_POR_DPTO.set(k, [...(DIVIPOLA_POR_DPTO.get(k) ?? []), m]);
}

const ALIAS_DPTO: Record<string, string> = {
  "DISTRITO CAPITAL DE BOGOTA": "BOGOTA D C",
  BOGOTA: "BOGOTA D C",
  "BOGOTA D C": "BOGOTA D C",
};

const ALIAS_MPIO: Record<string, string> = {
  BOGOTA: "BOGOTA D C",
  "BOGOTA D C": "BOGOTA D C",
  CALI: "SANTIAGO DE CALI",
  "SANTAFE DE ANTIOQUIA": "SANTA FE DE ANTIOQUIA",
  PIENDAMO: "PIENDAMO TUNIA",
};

const CAPITAL_POR_DPTO: Record<string, string> = {
  ANTIOQUIA: "05001",
  "BOGOTA D C": "11001",
  CALDAS: "17001",
  CAUCA: "19001",
  CHOCO: "27001",
  CORDOBA: "23001",
  CUNDINAMARCA: "11001",
  HUILA: "41001",
  QUINDIO: "63001",
  RISARALDA: "66001",
  "VALLE DEL CAUCA": "76001",
};

/**
 * Resuelve (departamento, ciudad, nombreEntidad) a un código DIVIPOLA oficial.
 * Cuando SECOP II trae "No Definido" en ciudad, busca el municipio explícito en
 * el nombre de la entidad (alcaldías/municipios/seccionales) o la capital de la
 * gobernación/entidad nacional.
 */
export function resolverDivipola(
  departamentoCrudo: string | null | undefined,
  ciudadCruda: string | null | undefined,
  nombreEntidadCrudo: string | null | undefined,
): { municipio: MunicipioDivipola; resueltoPorEntidad: boolean } {
  const dptoNormRaw = normalizarClaveTexto(departamentoCrudo ?? "");
  const dptoNorm = ALIAS_DPTO[dptoNormRaw] ?? dptoNormRaw;
  const mpioNormRaw = normalizarClaveTexto(ciudadCruda ?? "");
  const mpioNorm = ALIAS_MPIO[mpioNormRaw] ?? mpioNormRaw;

  if (
    dptoNorm &&
    dptoNorm !== "NO DEFINIDO" &&
    mpioNorm &&
    mpioNorm !== "NO DEFINIDO"
  ) {
    const exacto = DIVIPOLA_POR_PAR.get(`${dptoNorm}|${mpioNorm}`);
    if (exacto) return { municipio: exacto, resueltoPorEntidad: false };
  }

  // Fallback determinista cuando ciudad o departamento es "No Definido".
  const entidadNorm = normalizarClaveTexto(nombreEntidadCrudo ?? "");

  // 1. Buscar coincidencia explícita de municipio del mismo departamento en el nombre de la entidad.
  const candidatosDpto =
    dptoNorm && dptoNorm !== "NO DEFINIDO"
      ? (DIVIPOLA_POR_DPTO.get(dptoNorm) ?? [])
      : [];

  // Ordenar por longitud de nombre descendente para evitar que "CALI" gane a "CALIMA", etc.
  const ordenados = [...candidatosDpto].sort(
    (a, b) =>
      normalizarClaveTexto(b.municipio).length -
      normalizarClaveTexto(a.municipio).length,
  );
  for (const m of ordenados) {
    const nm = normalizarClaveTexto(m.municipio);
    if (nm.length >= 4 && ` ${entidadNorm} `.includes(` ${nm} `)) {
      return { municipio: m, resueltoPorEntidad: true };
    }
    // También contemplar alias como "CALI" -> "SANTIAGO DE CALI"
    if (
      m.codigo === "76001" &&
      ` ${entidadNorm} `.includes(" CALI ") &&
      !entidadNorm.includes("CALIMA")
    ) {
      return { municipio: m, resueltoPorEntidad: true };
    }
  }

  // 2. Si el nombre menciona explícitamente un departamento (ej. "GOBERNACION DEL CHOCO").
  for (const [dKey, capitalCodigo] of Object.entries(CAPITAL_POR_DPTO)) {
    if (
      entidadNorm.includes(`GOBERNACION DE ${dKey}`) ||
      entidadNorm.includes(`GOBERNACION DEL ${dKey}`)
    ) {
      const cap = municipioPorCodigo(capitalCodigo);
      if (cap) return { municipio: cap, resueltoPorEntidad: true };
    }
  }

  // 3. Capital del departamento cuando es entidad departamental o nacional con sede en el dpto.
  if (dptoNorm && CAPITAL_POR_DPTO[dptoNorm]) {
    const cap = municipioPorCodigo(CAPITAL_POR_DPTO[dptoNorm]);
    if (cap) return { municipio: cap, resueltoPorEntidad: true };
  }

  // 4. Último recurso para entidades nacionales sin departamento ni ciudad: Bogotá D.C.
  const bogota = municipioPorCodigo("11001");
  if (!bogota) {
    throw new Error("DIVIPOLA no contiene 11001");
  }
  return { municipio: bogota, resueltoPorEntidad: true };
}

/** Trunca a 280 caracteres y anula el objeto en persona natural si contiene 6+ dígitos seguidos. */
export function normalizarObjeto(
  textoCrudo: string | null | undefined,
  esPersonaNatural: boolean,
): string | null {
  if (!textoCrudo) return null;
  const limpio = textoCrudo.replace(/\s+/g, " ").trim();
  if (!limpio) return null;
  if (esPersonaNatural && /\d{6,}/.test(limpio)) {
    return null;
  }
  if (limpio.length <= MAX_OBJETO_CHARS) return limpio;
  return `${limpio.slice(0, MAX_OBJETO_CHARS - 1).trimEnd()}…`;
}

export function extraerUrlProceso(
  urlproceso: ContratoCrudo["urlproceso"],
): string | null {
  if (!urlproceso) return null;
  if (typeof urlproceso === "string") {
    const s = urlproceso.trim();
    return s.length > 0 ? s : null;
  }
  if (typeof urlproceso.url === "string") {
    const s = urlproceso.url.trim();
    return s.length > 0 ? s : null;
  }
  return null;
}

/**
 * En Colombia los NIT de persona jurídica emitidos por la DIAN tienen 9 dígitos
 * iniciando en 8 o 9 (o 10 dígitos cuando SECOP incluye el dígito de verificación).
 * Un NIT con menos dígitos o que inicia en otro dígito corresponde a la cédula de
 * una persona natural comerciante.
 */
export function esNitPersonaJuridica(nit: string): boolean {
  const digitos = nit.replace(/[^0-9]/g, "");
  return /^[89]\d{8,9}$/.test(digitos);
}

export function normalizarNitBase9(nit: string): string | null {
  const digitos = nit.replace(/[^0-9]/g, "");
  if (/^[89]\d{9}$/.test(digitos)) return digitos.slice(0, 9);
  return null;
}

export function variantesNitParaSanciones(nit: string): string[] {
  const out = new Set<string>();
  const limpio = nit.trim();
  if (limpio) out.add(limpio);
  const digitos = limpio.replace(/[^0-9]/g, "");
  if (digitos) {
    out.add(digitos);
    if (/^[89]\d{8}$/.test(digitos)) {
      const dv = digitoVerificacionNit(digitos);
      out.add(`${digitos}${dv}`);
      out.add(`${digitos}-${dv}`);
    } else if (/^[89]\d{9}$/.test(digitos)) {
      const base = digitos.slice(0, 9);
      const dv = digitos.slice(9);
      out.add(base);
      out.add(`${base}-${dv}`);
    }
  }
  return [...out];
}

export function fechaRuesAIso(fecha: string | null | undefined): string | null {
  if (!fecha) return null;
  const s = fecha.trim();
  if (/^\d{8}$/.test(s)) {
    const y = s.slice(0, 4);
    const m = s.slice(4, 6);
    const d = s.slice(6, 8);
    if (
      Number(m) >= 1 &&
      Number(m) <= 12 &&
      Number(d) >= 1 &&
      Number(d) <= 31
    ) {
      return `${y}-${m}-${d}`;
    }
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return null;
}

export function esMenosDe12MesesAntes(
  fechaInicioIso: string,
  fechaReferenciaIso: string,
): boolean {
  const ref = new Date(`${fechaReferenciaIso}T00:00:00Z`);
  if (Number.isNaN(ref.getTime())) return false;
  const limite = new Date(ref.getTime());
  limite.setUTCFullYear(limite.getUTCFullYear() - 1);
  // Ajuste de 29 de febrero, igual que en packages/ontology/src/verificaciones.ts.
  if (limite.getUTCMonth() !== ref.getUTCMonth()) {
    limite.setUTCDate(0);
  }
  return fechaInicioIso > limite.toISOString().slice(0, 10);
}

/**
 * Mapeo explícito de división CIIU (2 dígitos) a sección CIIU Rev. 4 A.C. (DANE).
 */
export function seccionCiiuDesdeCodigo(
  ciiu: string | null | undefined,
): string | null {
  if (!ciiu) return null;
  const m = /(\d{2})/.exec(ciiu.trim());
  if (!m) return null;
  const div = Number.parseInt(m[1], 10);
  if (div >= 1 && div <= 3) return "A"; // Agricultura, ganadería, silvicultura y pesca
  if (div >= 5 && div <= 9) return "B"; // Minas y canteras
  if (div >= 10 && div <= 33) return "C"; // Industrias manufactureras
  if (div === 35) return "D"; // Electricidad, gas, vapor y aire acondicionado
  if (div >= 36 && div <= 39) return "E"; // Agua, saneamiento y residuos
  if (div >= 41 && div <= 43) return "F"; // Construcción
  if (div >= 45 && div <= 47) return "G"; // Comercio al por mayor y al por menor
  if (div >= 49 && div <= 53) return "H"; // Transporte y almacenamiento
  if (div >= 55 && div <= 56) return "I"; // Alojamiento y servicios de comida
  if (div >= 58 && div <= 63) return "J"; // Información y comunicaciones
  if (div >= 64 && div <= 66) return "K"; // Actividades financieras y de seguros
  if (div === 68) return "L"; // Actividades inmobiliarias
  if (div >= 69 && div <= 75) return "M"; // Actividades profesionales, científicas y técnicas
  if (div >= 77 && div <= 82) return "N"; // Actividades de servicios administrativos y de apoyo
  if (div === 84) return "O"; // Administración pública y defensa
  if (div === 85) return "P"; // Educación
  if (div >= 86 && div <= 88) return "Q"; // Salud humana y asistencia social
  if (div >= 90 && div <= 93) return "R"; // Actividades artísticas, de entretenimiento y recreación
  if (div >= 94 && div <= 96) return "S"; // Otras actividades de servicios (asociaciones, etc.)
  return null;
}

/**
 * Tabla explícita de segmentos UNSPSC (2 dígitos) -> secciones CIIU compatibles.
 * Solo se emite ACTIVIDAD_DISTINTA cuando tanto la sección CIIU como el segmento
 * UNSPSC están en esta tabla y no se corresponden.
 */
export const SECCIONES_CIIU_COMPATIBLES_POR_UNSPSC: Readonly<
  Record<string, readonly string[]>
> = {
  // Bienes físicos (manufactura, agro, minería, comercio, y construcción para insumos de obra)
  "15": ["B", "C", "D", "G", "H"], // Combustibles y lubricantes
  "22": ["C", "F", "G", "N"], // Maquinaria y accesorios para construcción
  "26": ["C", "D", "F", "G"], // Maquinaria de generación y distribución de energía
  "27": ["C", "F", "G"], // Herramientas y maquinaria general
  "30": ["B", "C", "F", "G"], // Estructuras, edificación y materiales de construcción
  "31": ["C", "F", "G"], // Componentes y suministros de manufactura
  "40": ["C", "D", "E", "F", "G"], // Sistemas de distribución y acondicionamiento
  "43": ["C", "G", "J", "M", "N"], // TI, difusión y telecomunicaciones
  "48": ["C", "G", "I"], // Maquinaria de servicios y alimentación
  "49": ["C", "G", "P", "R"], // Equipos deportivos, recreativos y de campo
  "50": ["A", "C", "G", "I"], // Alimentos, bebidas y tabaco
  // Servicios
  "70": ["A", "E", "M", "N", "O", "S"], // Servicios agropecuarios, ambientales y forestales
  "72": ["C", "D", "E", "F", "L", "M", "N"], // Servicios de edificación, construcción y mantenimiento
  "76": ["E", "F", "N"], // Servicios de limpieza, descontaminación y residuos
  "78": ["G", "H", "N"], // Servicios de transporte, almacenaje y correo
  "80": ["J", "K", "L", "M", "N", "O", "P", "Q", "S"], // Servicios de gestión, profesionales y administrativos
  "81": ["C", "D", "E", "F", "J", "M", "N", "P"], // Servicios basados en ingeniería, investigación y tecnología
  "82": ["J", "M", "N", "R", "S"], // Servicios editoriales, de diseño, gráficos y comunicación
  "83": ["D", "E", "F", "J", "O"], // Servicios públicos y servicios relacionados con el sector público
  "84": ["K", "M", "O"], // Servicios financieros y de seguros
  "90": ["G", "H", "I", "N", "R", "S"], // Servicios de viajes, alimentación, alojamiento y entretenimiento
  "93": ["M", "N", "O", "P", "Q", "R", "S"], // Servicios políticos, cívicos y de asuntos sociales
  "94": ["O", "P", "Q", "R", "S"], // Organizaciones y clubes
  "95": ["F", "L", "M", "O"], // Terrenos, edificios, estructuras y vías
};

export function extraerSegmentoUnspsc(
  unspsc: string | null | undefined,
): string | null {
  if (!unspsc) return null;
  const m = /(?:V\d+\.)?(\d{2})\d{4,}/.exec(unspsc.trim());
  return m ? m[1] : null;
}

export function evaluarActividadDistinta(
  ciiu: string | null,
  segmentosUnspsc: readonly string[],
): { distinta: boolean; seccionCiiu: string; segmentosAjeno: string[] } | null {
  const seccion = seccionCiiuDesdeCodigo(ciiu);
  if (!seccion) return null;
  const conocidos = [
    ...new Set(
      segmentosUnspsc.filter((s) => s in SECCIONES_CIIU_COMPATIBLES_POR_UNSPSC),
    ),
  ].sort();
  if (conocidos.length === 0) return null;
  const ajenos = conocidos.filter(
    (seg) => !SECCIONES_CIIU_COMPATIBLES_POR_UNSPSC[seg].includes(seccion),
  );
  if (ajenos.length === 0) {
    return { distinta: false, seccionCiiu: seccion, segmentosAjeno: [] };
  }
  // Solo marcar si ninguno de los segmentos conocidos contratados es compatible con la sección CIIU,
  // para evitar falsos positivos en proveedores multiservicio con un ítem accesorio.
  const tieneCompatible = conocidos.some((seg) =>
    SECCIONES_CIIU_COMPATIBLES_POR_UNSPSC[seg].includes(seccion),
  );
  if (tieneCompatible) {
    return { distinta: false, seccionCiiu: seccion, segmentosAjeno: [] };
  }
  return { distinta: true, seccionCiiu: seccion, segmentosAjeno: ajenos };
}

/** Devuelve semana ISO (`YYYY-Www`) y lunes/domingo en formato `YYYY-MM-DD`. */
export function semanaIso(fechaIso: string): {
  semana: string;
  inicio: string;
  fin: string;
} {
  const fecha = new Date(`${fechaIso}T00:00:00Z`);
  if (Number.isNaN(fecha.getTime())) {
    throw new Error(`Fecha ISO inválida: ${fechaIso}`);
  }
  const diaSemana = (fecha.getUTCDay() + 6) % 7; // 0 = lunes, 6 = domingo
  const lunes = new Date(fecha.getTime());
  lunes.setUTCDate(lunes.getUTCDate() - diaSemana);

  const domingo = new Date(lunes.getTime());
  domingo.setUTCDate(domingo.getUTCDate() + 6);

  const jueves = new Date(lunes.getTime());
  jueves.setUTCDate(jueves.getUTCDate() + 3);
  const anioIso = jueves.getUTCFullYear();
  const inicioAnio = new Date(Date.UTC(anioIso, 0, 1));
  const diasDesdeInicio = Math.floor(
    (jueves.getTime() - inicioAnio.getTime()) / 86_400_000,
  );
  const numSemana = Math.floor(diasDesdeInicio / 7) + 1;

  return {
    semana: `${anioIso}-W${String(numSemana).padStart(2, "0")}`,
    inicio: lunes.toISOString().slice(0, 10),
    fin: domingo.toISOString().slice(0, 10),
  };
}

function slugId(capa: CapaFlujo, etiqueta: string): string {
  const base = normalizarClaveTexto(etiqueta)
    .toLowerCase()
    .replace(/\s+/g, "_");
  return `${capa}:${base || "sin_dato"}`;
}

function sumarMapaBigInt(
  mapa: Map<string, bigint>,
  clave: string,
  delta: bigint,
) {
  if (delta <= 0n) return;
  mapa.set(clave, (mapa.get(clave) ?? 0n) + delta);
}

const FUENTES_FLUJO: ReadonlyArray<{
  clave: keyof ContratoInstantanea["fuentes"] | "sin_desagregar";
  etiqueta: string;
}> = [
  { clave: "pgn", etiqueta: "PGN" },
  { clave: "sgp", etiqueta: "SGP" },
  { clave: "sgr", etiqueta: "Regalías (SGR)" },
  { clave: "propiosTerritoriales", etiqueta: "Propios territoriales" },
  { clave: "credito", etiqueta: "Recursos de crédito" },
  { clave: "propios", etiqueta: "Recursos propios" },
  { clave: "sin_desagregar", etiqueta: "Sin desagregar" },
];

export function construirFlujo(
  contratos: readonly ContratoInstantanea[],
): FlujoInstantanea {
  const capas: CapaFlujo[] = [
    "fuente",
    "orden",
    "entidad",
    "modalidad",
    "tipo",
    "estado",
  ];

  // Top 14 entidades por valor contratado (desempate alfabético por nombre)
  const valorPorEntidad = new Map<string, bigint>();
  for (const c of contratos) {
    sumarMapaBigInt(valorPorEntidad, c.entidad.nombre, BigInt(c.valorCop));
  }
  const topEntidades = new Set(
    [...valorPorEntidad.entries()]
      .sort((a, b) => {
        if (b[1] !== a[1]) return b[1] > a[1] ? 1 : -1;
        return a[0].localeCompare(b[0], "es");
      })
      .slice(0, TOP_ENTIDADES_FLUJO)
      .map(([nombre]) => nombre),
  );

  const nodosMapa = new Map<
    string,
    { id: string; capa: CapaFlujo; etiqueta: string; valor: bigint }
  >();
  const enlacesMapa = new Map<
    string,
    { origen: string; destino: string; valor: bigint; contratos: number }
  >();

  function acumularNodo(
    capa: CapaFlujo,
    id: string,
    etiqueta: string,
    valor: bigint,
  ) {
    if (valor <= 0n) return;
    const prev = nodosMapa.get(id);
    if (prev) {
      prev.valor += valor;
    } else {
      nodosMapa.set(id, { id, capa, etiqueta, valor });
    }
  }

  function acumularEnlace(origen: string, destino: string, valor: bigint) {
    if (valor <= 0n) return;
    const key = `${origen}→${destino}`;
    const prev = enlacesMapa.get(key);
    if (prev) {
      prev.valor += valor;
      prev.contratos += 1;
    } else {
      enlacesMapa.set(key, { origen, destino, valor, contratos: 1 });
    }
  }

  for (const c of contratos) {
    const valor = BigInt(c.valorCop);
    if (valor <= 0n) continue;

    const ordenEtiqueta = c.entidad.orden || "Sin orden";
    const ordenId = slugId("orden", ordenEtiqueta);

    const entidadEtiqueta = topEntidades.has(c.entidad.nombre)
      ? c.entidad.nombre
      : "Otras entidades";
    const entidadId = slugId("entidad", entidadEtiqueta);

    const modalidadEtiqueta = c.modalidad || "Sin modalidad";
    const modalidadId = slugId("modalidad", modalidadEtiqueta);

    const tipoEtiqueta = c.tipoContrato || "Sin tipo";
    const tipoId = slugId("tipo", tipoEtiqueta);

    // 1. fuente -> orden (conservando el peso exacto de valorCop)
    let restanteFuente = valor;
    const desgloseFuentes: Array<{
      id: string;
      etiqueta: string;
      monto: bigint;
    }> = [];
    for (const f of FUENTES_FLUJO) {
      if (f.clave === "sin_desagregar") continue;
      const bruto = BigInt(c.fuentes[f.clave]);
      const asignado = bruto > restanteFuente ? restanteFuente : bruto;
      if (asignado > 0n) {
        desgloseFuentes.push({
          id: `fuente:${f.clave}`,
          etiqueta: f.etiqueta,
          monto: asignado,
        });
        restanteFuente -= asignado;
      }
    }
    if (restanteFuente > 0n) {
      desgloseFuentes.push({
        id: "fuente:sin_desagregar",
        etiqueta: "Sin desagregar",
        monto: restanteFuente,
      });
    }
    for (const df of desgloseFuentes) {
      acumularNodo("fuente", df.id, df.etiqueta, df.monto);
      acumularEnlace(df.id, ordenId, df.monto);
    }

    // 2. orden -> entidad -> modalidad -> tipo
    acumularNodo("orden", ordenId, ordenEtiqueta, valor);
    acumularEnlace(ordenId, entidadId, valor);

    acumularNodo("entidad", entidadId, entidadEtiqueta, valor);
    acumularEnlace(entidadId, modalidadId, valor);

    acumularNodo("modalidad", modalidadId, modalidadEtiqueta, valor);
    acumularEnlace(modalidadId, tipoId, valor);

    acumularNodo("tipo", tipoId, tipoEtiqueta, valor);

    // 3. tipo -> estado (conservando valorCop exactamente)
    const pagadoBruto = BigInt(c.pagadoCop);
    const facturadoBruto = BigInt(c.facturadoCop);
    const pagado = pagadoBruto > valor ? valor : pagadoBruto;
    const facturadoTope = facturadoBruto > valor ? valor : facturadoBruto;
    const facturadoSinPagar =
      facturadoTope > pagado ? facturadoTope - pagado : 0n;
    const sinFacturar = valor - pagado - facturadoSinPagar;

    const estados: Array<{ id: string; etiqueta: string; monto: bigint }> = [
      { id: "estado:pagado", etiqueta: "pagado", monto: pagado },
      {
        id: "estado:facturado_sin_pagar",
        etiqueta: "facturado sin pagar",
        monto: facturadoSinPagar,
      },
      {
        id: "estado:sin_facturar",
        etiqueta: "sin facturar",
        monto: sinFacturar,
      },
    ];
    for (const e of estados) {
      if (e.monto > 0n) {
        acumularNodo("estado", e.id, e.etiqueta, e.monto);
        acumularEnlace(tipoId, e.id, e.monto);
      }
    }
  }

  const ordenCapa = new Map<CapaFlujo, number>(
    capas.map((capa, idx) => [capa, idx]),
  );

  const nodos: NodoFlujo[] = [...nodosMapa.values()]
    .sort((a, b) => {
      const ca = ordenCapa.get(a.capa) ?? 0;
      const cb = ordenCapa.get(b.capa) ?? 0;
      if (ca !== cb) return ca - cb;
      if (b.valor !== a.valor) return b.valor > a.valor ? 1 : -1;
      return a.id.localeCompare(b.id);
    })
    .map((n) => ({
      id: n.id,
      capa: n.capa,
      etiqueta: n.etiqueta,
      valorCop: n.valor.toString(),
    }));

  const enlaces: EnlaceFlujo[] = [...enlacesMapa.values()]
    .sort((a, b) => {
      if (a.origen !== b.origen) return a.origen.localeCompare(b.origen);
      if (a.destino !== b.destino) return a.destino.localeCompare(b.destino);
      return 0;
    })
    .map((e) => ({
      origen: e.origen,
      destino: e.destino,
      valorCop: e.valor.toString(),
      contratos: e.contratos,
    }));

  return { capas, nodos, enlaces };
}

export interface EntradaInstantanea {
  extraidoEn: string;
  corteDatos: string;
  filtro?: string;
  fuentes: FuenteMeta[];
  contratosCrudos: readonly ContratoCrudo[];
  proveedoresSecop: readonly ProveedorSecopCrudo[];
  registrosRues: readonly RegistroRuesCrudo[];
  sanciones: readonly SancionCruda[];
  advertenciasExtra?: readonly string[];
}

export function construirInstantanea(
  entrada: EntradaInstantanea,
): InstantaneaSismo {
  // Índices de enriquecimiento (RUES primero para detectar persona natural comerciante con NIT)
  const ruesPorDoc = new Map<string, RegistroRuesCrudo[]>();
  for (const r of entrada.registrosRues) {
    const doc = String(r.numero_identificacion ?? "").trim();
    if (!doc) continue;
    const lista = ruesPorDoc.get(doc) ?? [];
    lista.push(r);
    ruesPorDoc.set(doc, lista);
  }

  // Orden estable por id_contrato antes de asignar IDs opacos pn-XXXX.
  const crudosOrdenados = [...entrada.contratosCrudos].sort((a, b) =>
    String(a.id_contrato).localeCompare(String(b.id_contrato)),
  );

  let secuenciaPn = 0;
  let resueltosPorEntidad = 0;
  let objetosAnuladosPn = 0;
  let noNitNoCc = 0;
  let nitPersonaNatural = 0;

  const contratos: ContratoInstantanea[] = [];
  const codigoProveedorPorNit = new Map<string, string>();
  const segmentosUnspscPorNit = new Map<string, Set<string>>();

  for (const r of crudosOrdenados) {
    const id = String(r.id_contrato).trim();
    const firmadoEn = String(r.fecha_de_firma ?? "").slice(0, 10);
    const tipoDoc = String(r.tipodocproveedor ?? "").trim();
    const docCrudo = String(r.documento_proveedor ?? "").trim();
    const base9Crudo = normalizarNitBase9(docCrudo);
    const filasRuesCrudo =
      ruesPorDoc.get(docCrudo) ??
      (base9Crudo ? ruesPorDoc.get(base9Crudo) : undefined) ??
      [];
    const ruesMarcaNatural = filasRuesCrudo.some((f) =>
      /PERSONA NATURAL/i.test(String(f.organizacion_juridica ?? "")),
    );
    const esNitJuridico =
      tipoDoc === "NIT" && esNitPersonaJuridica(docCrudo) && !ruesMarcaNatural;
    if (tipoDoc === "NIT" && !esNitJuridico) {
      nitPersonaNatural += 1;
    } else if (tipoDoc !== "NIT" && tipoDoc !== "Cédula de Ciudadanía") {
      noNitNoCc += 1;
    }

    const { municipio, resueltoPorEntidad } = resolverDivipola(
      r.departamento,
      r.ciudad,
      r.nombre_entidad,
    );
    if (!esMunicipioValido(municipio.codigo)) {
      throw new Error(`Código DIVIPOLA inválido: ${municipio.codigo}`);
    }
    if (resueltoPorEntidad) resueltosPorEntidad += 1;

    let proveedor: ContratoInstantanea["proveedor"];
    if (esNitJuridico) {
      const nit = docCrudo;
      const nombre = String(r.proveedor_adjudicado ?? "").trim() || null;
      proveedor = { tipo: "juridica", id: nit, nombre };
      const codProv = String(r.codigo_proveedor ?? "").trim();
      if (codProv && !codigoProveedorPorNit.has(nit)) {
        codigoProveedorPorNit.set(nit, codProv);
      }
      const seg = extraerSegmentoUnspsc(r.codigo_de_categoria_principal);
      if (seg) {
        const set = segmentosUnspscPorNit.get(nit) ?? new Set<string>();
        set.add(seg);
        segmentosUnspscPorNit.set(nit, set);
      }
    } else {
      secuenciaPn += 1;
      proveedor = {
        tipo: "natural",
        id: `pn-${String(secuenciaPn).padStart(4, "0")}`,
        nombre: null,
      };
    }

    const objetoOriginal = r.objeto_del_contrato ?? null;
    const objeto = normalizarObjeto(objetoOriginal, !esNitJuridico);
    if (
      !esNitJuridico &&
      objetoOriginal &&
      objetoOriginal.trim() &&
      objeto === null
    ) {
      objetosAnuladosPn += 1;
    }

    const valorCop = pesosDesdeDecimal(r.valor_del_contrato);
    const facturadoCop = pesosDesdeDecimal(r.valor_facturado);
    const pagadoCop = pesosDesdeDecimal(r.valor_pagado);

    contratos.push({
      id,
      url: extraerUrlProceso(r.urlproceso),
      firmadoEn,
      entidad: {
        nit: String(r.nit_entidad ?? "").trim(),
        nombre: String(r.nombre_entidad ?? "").trim(),
        orden: String(r.orden ?? "").trim(),
        departamento: municipio.departamento,
        municipio: municipio.municipio,
        divipola: municipio.codigo,
      },
      proveedor,
      modalidad: String(r.modalidad_de_contratacion ?? "").trim(),
      justificacion: String(r.justificacion_modalidad_de ?? "").trim(),
      tipoContrato: String(r.tipo_de_contrato ?? "").trim(),
      unspsc: String(r.codigo_de_categoria_principal ?? "").trim(),
      objeto,
      valorCop: valorCop.toString(),
      facturadoCop: facturadoCop.toString(),
      pagadoCop: pagadoCop.toString(),
      fuentes: {
        pgn: pesosDesdeDecimal(
          r.presupuesto_general_de_la_nacion_pgn,
        ).toString(),
        sgp: pesosDesdeDecimal(r.sistema_general_de_participaciones).toString(),
        sgr: pesosDesdeDecimal(r.sistema_general_de_regal_as).toString(),
        propiosTerritoriales: pesosDesdeDecimal(
          r.recursos_propios_alcald_as_gobernaciones_y_resguardos_ind_genas_,
        ).toString(),
        credito: pesosDesdeDecimal(r.recursos_de_credito).toString(),
        propios: pesosDesdeDecimal(r.recursos_propios).toString(),
      },
    });
  }

  // Índices de enriquecimiento de proveedores jurídicos
  const secopPorNit = new Map<string, ProveedorSecopCrudo>();
  const secopPorCodigo = new Map<string, ProveedorSecopCrudo>();
  for (const p of entrada.proveedoresSecop) {
    const nit = String(p.nit ?? "").trim();
    const cod = String(p.codigo ?? "").trim();
    const fecha = String(p.fecha_creacion ?? "").slice(0, 10);
    if (nit) {
      const prev = secopPorNit.get(nit);
      const prevFecha = String(prev?.fecha_creacion ?? "").slice(0, 10);
      if (!prev || (fecha && (!prevFecha || fecha < prevFecha))) {
        secopPorNit.set(nit, p);
      }
    }
    if (cod && !secopPorCodigo.has(cod)) {
      secopPorCodigo.set(cod, p);
    }
  }

  const sancionesPorDoc = new Map<string, SancionCruda[]>();
  for (const s of entrada.sanciones) {
    const doc = String(s.documento_contratista ?? "").trim();
    if (!doc) continue;
    const lista = sancionesPorDoc.get(doc) ?? [];
    lista.push(s);
    sancionesPorDoc.set(doc, lista);
  }

  // Agregación de proveedores jurídicos
  const provAcum = new Map<
    string,
    {
      nit: string;
      nombre: string;
      contratos: number;
      valor: bigint;
      pagado: bigint;
      primeraFirma: string;
    }
  >();

  for (const c of contratos) {
    if (c.proveedor.tipo !== "juridica") continue;
    const nit = c.proveedor.id;
    const prev = provAcum.get(nit);
    if (prev) {
      prev.contratos += 1;
      prev.valor += BigInt(c.valorCop);
      prev.pagado += BigInt(c.pagadoCop);
      if (
        c.firmadoEn &&
        (!prev.primeraFirma || c.firmadoEn < prev.primeraFirma)
      ) {
        prev.primeraFirma = c.firmadoEn;
      }
    } else {
      provAcum.set(nit, {
        nit,
        nombre: c.proveedor.nombre ?? nit,
        contratos: 1,
        valor: BigInt(c.valorCop),
        pagado: BigInt(c.pagadoCop),
        primeraFirma: c.firmadoEn,
      });
    }
  }

  const proveedores: ProveedorInstantanea[] = [...provAcum.values()]
    .map((p) => {
      const base9 = normalizarNitBase9(p.nit);
      const codSecop = codigoProveedorPorNit.get(p.nit);
      const regSecop =
        secopPorNit.get(p.nit) ??
        (codSecop ? secopPorCodigo.get(codSecop) : undefined) ??
        (base9 ? secopPorNit.get(base9) : undefined) ??
        null;

      const secopRegistradoEn = regSecop?.fecha_creacion
        ? String(regSecop.fecha_creacion).slice(0, 10)
        : null;

      const filasRues =
        ruesPorDoc.get(p.nit) ??
        (base9 ? ruesPorDoc.get(base9) : undefined) ??
        [];

      // Estado vigente: priorizar ACTIVA, luego matrícula más reciente
      const filaVigente =
        filasRues.find((f) => f.estado_matricula === "ACTIVA") ??
        [...filasRues].sort((a, b) =>
          String(b.fecha_matricula ?? "").localeCompare(
            String(a.fecha_matricula ?? ""),
          ),
        )[0] ??
        null;

      // Fecha de matrícula más antigua entre cámaras (evita falsos positivos por traslado de domicilio)
      const fechasRues = filasRues
        .map((f) => fechaRuesAIso(f.fecha_matricula))
        .filter((f): f is string => f !== null)
        .sort();
      const ruesMatriculadoEn = fechasRues[0] ?? null;

      const ciiu = filaVigente?.cod_ciiu_act_econ_pri
        ? String(filaVigente.cod_ciiu_act_econ_pri).trim()
        : null;
      const estadoMatricula = filaVigente?.estado_matricula
        ? String(filaVigente.estado_matricula).trim()
        : null;
      const ultimoAnoParsed = filaVigente?.ultimo_ano_renovado
        ? Number.parseInt(String(filaVigente.ultimo_ano_renovado).trim(), 10)
        : Number.NaN;
      const ultimoAnoRenovado = Number.isFinite(ultimoAnoParsed)
        ? ultimoAnoParsed
        : null;

      const senales: SenalProveedor[] = [];

      if (secopRegistradoEn && secopRegistradoEn >= FECHA_SISMO) {
        senales.push({
          codigo: "REGISTRO_SECOP_POSTERIOR",
          detalle: `Registrado en SECOP II (qmzu-gj57) el ${secopRegistradoEn}, en o después de la fecha del sismo (${FECHA_SISMO}).`,
        });
      }

      if (filasRues.length === 0) {
        senales.push({
          codigo: "SIN_REGISTRO_ABIERTO",
          detalle:
            "NIT no encontrado en el conjunto abierto de Confecámaras (c82u-588k); esto no constituye prueba de irregularidad.",
        });
      } else {
        if (
          ruesMatriculadoEn &&
          p.primeraFirma &&
          esMenosDe12MesesAntes(ruesMatriculadoEn, p.primeraFirma)
        ) {
          senales.push({
            codigo: "EMPRESA_RECIENTE",
            detalle: `Matrícula en RUES abierto del ${ruesMatriculadoEn}, menos de 12 meses antes de su primer contrato en el conjunto (${p.primeraFirma}).`,
          });
        }

        if (estadoMatricula && estadoMatricula !== "ACTIVA") {
          senales.push({
            codigo: "MATRICULA_NO_ACTIVA",
            detalle: `Estado de matrícula en RUES abierto (c82u-588k): "${estadoMatricula}" (distinto de ACTIVA).`,
          });
        }

        if (ultimoAnoRenovado !== null && ultimoAnoRenovado < 2026) {
          senales.push({
            codigo: "SIN_RENOVAR",
            detalle: `Último año renovado en RUES abierto (c82u-588k): ${ultimoAnoRenovado} (anterior a 2026).`,
          });
        }

        const segs = [...(segmentosUnspscPorNit.get(p.nit) ?? [])];
        const evalAct = evaluarActividadDistinta(ciiu, segs);
        if (evalAct?.distinta) {
          senales.push({
            codigo: "ACTIVIDAD_DISTINTA",
            detalle: `CIIU principal ${ciiu} (sección ${evalAct.seccionCiiu}) no corresponde al segmento UNSPSC contratado (${evalAct.segmentosAjeno.join(", ")}).`,
          });
        }
      }

      // Sanciones previas en SECOP I (4n4q-k399)
      const clavesSan = variantesNitParaSanciones(p.nit);
      const sancionesUnicas = new Set<string>();
      for (const k of clavesSan) {
        for (const s of sancionesPorDoc.get(k) ?? []) {
          sancionesUnicas.add(
            `${s.numero_de_resolucion ?? ""}|${s.fecha_de_firmeza ?? ""}|${s.valor_sancion ?? ""}`,
          );
        }
      }
      if (sancionesUnicas.size > 0) {
        senales.push({
          codigo: "SANCION_PREVIA",
          detalle: `Registra ${sancionesUnicas.size} sanción(es) en Multas y Sanciones SECOP I (4n4q-k399).`,
        });
      }

      return {
        nit: p.nit,
        nombre: p.nombre,
        contratos: p.contratos,
        valorCop: p.valor.toString(),
        pagadoCop: p.pagado.toString(),
        secopRegistradoEn,
        ruesMatriculadoEn,
        ciiu,
        estadoMatricula,
        ultimoAnoRenovado,
        senales,
      };
    })
    .sort((a, b) => {
      const va = BigInt(a.valorCop);
      const vb = BigInt(b.valorCop);
      if (vb !== va) return vb > va ? 1 : -1;
      return a.nit.localeCompare(b.nit);
    });

  // Agregación territorial por DIVIPOLA
  const terrMapa = new Map<
    string,
    {
      divipola: string;
      municipio: string;
      departamento: string;
      contratos: number;
      valor: bigint;
      pagado: bigint;
      entidades: Set<string>;
      proveedores: Set<string>;
    }
  >();

  for (const c of contratos) {
    const key = c.entidad.divipola;
    const prev = terrMapa.get(key);
    if (prev) {
      prev.contratos += 1;
      prev.valor += BigInt(c.valorCop);
      prev.pagado += BigInt(c.pagadoCop);
      prev.entidades.add(c.entidad.nombre);
      prev.proveedores.add(c.proveedor.id);
    } else {
      terrMapa.set(key, {
        divipola: key,
        municipio: c.entidad.municipio,
        departamento: c.entidad.departamento,
        contratos: 1,
        valor: BigInt(c.valorCop),
        pagado: BigInt(c.pagadoCop),
        entidades: new Set([c.entidad.nombre]),
        proveedores: new Set([c.proveedor.id]),
      });
    }
  }

  const territorio: TerritorioInstantanea[] = [...terrMapa.values()]
    .map((t) => ({
      divipola: t.divipola,
      municipio: t.municipio,
      departamento: t.departamento,
      contratos: t.contratos,
      valorCop: t.valor.toString(),
      pagadoCop: t.pagado.toString(),
      entidades: t.entidades.size,
      proveedores: t.proveedores.size,
    }))
    .sort((a, b) => {
      const va = BigInt(a.valorCop);
      const vb = BigInt(b.valorCop);
      if (vb !== va) return vb > va ? 1 : -1;
      return a.divipola.localeCompare(b.divipola);
    });

  // Agregación por semana ISO
  const semMapa = new Map<
    string,
    {
      semana: string;
      inicio: string;
      fin: string;
      contratos: number;
      valor: bigint;
      facturado: bigint;
      pagado: bigint;
    }
  >();

  for (const c of contratos) {
    const s = semanaIso(c.firmadoEn);
    const prev = semMapa.get(s.semana);
    if (prev) {
      prev.contratos += 1;
      prev.valor += BigInt(c.valorCop);
      prev.facturado += BigInt(c.facturadoCop);
      prev.pagado += BigInt(c.pagadoCop);
    } else {
      semMapa.set(s.semana, {
        semana: s.semana,
        inicio: s.inicio,
        fin: s.fin,
        contratos: 1,
        valor: BigInt(c.valorCop),
        facturado: BigInt(c.facturadoCop),
        pagado: BigInt(c.pagadoCop),
      });
    }
  }

  const semanas: SemanaInstantanea[] = [...semMapa.values()]
    .sort((a, b) => a.semana.localeCompare(b.semana))
    .map((s) => ({
      semana: s.semana,
      inicio: s.inicio,
      fin: s.fin,
      contratos: s.contratos,
      valorCop: s.valor.toString(),
      facturadoCop: s.facturado.toString(),
      pagadoCop: s.pagado.toString(),
    }));

  // Flujo Sankey
  const flujo = construirFlujo(contratos);

  // Totales exactos calculados desde contratos
  let totalValor = 0n;
  let totalPagado = 0n;
  let totalFacturado = 0n;
  const entidadesUnicas = new Set<string>();
  let contratosPersonaNatural = 0;

  for (const c of contratos) {
    totalValor += BigInt(c.valorCop);
    totalPagado += BigInt(c.pagadoCop);
    totalFacturado += BigInt(c.facturadoCop);
    entidadesUnicas.add(c.entidad.nombre);
    if (c.proveedor.tipo === "natural") contratosPersonaNatural += 1;
  }

  const advertencias: string[] = [...(entrada.advertenciasExtra ?? [])];
  if (resueltosPorEntidad > 0) {
    advertencias.push(
      `${resueltosPorEntidad} contratos llegaron de SECOP II con ciudad o departamento "No Definido" y se resolvieron al municipio oficial DIVIPOLA según el nombre o sede de la entidad contratante.`,
    );
  }
  if (nitPersonaNatural > 0) {
    advertencias.push(
      `${nitPersonaNatural} contratos marcados en SECOP II como NIT corresponden a persona natural comerciante (cédula como NIT o RUES PERSONA NATURAL) y se anonimizaron como persona natural (Ley 1581 de 2012).`,
    );
  }
  if (noNitNoCc > 0) {
    advertencias.push(
      `${noNitNoCc} contratos con tipodocproveedor distinto de NIT y de Cédula de Ciudadanía se anonimizaron como persona natural (Ley 1581 de 2012).`,
    );
  }
  if (objetosAnuladosPn > 0) {
    advertencias.push(
      `${objetosAnuladosPn} contratos de persona natural tuvieron el campo objeto anulado por contener secuencias de 6 o más dígitos.`,
    );
  }

  const meta: MetaInstantanea = {
    extraidoEn: entrada.extraidoEn,
    corteDatos: entrada.corteDatos,
    filtro: entrada.filtro ?? FILTRO_CORE,
    fuentes: [...entrada.fuentes].sort((a, b) => a.id.localeCompare(b.id)),
    totales: {
      contratos: contratos.length,
      valorCop: totalValor.toString(),
      pagadoCop: totalPagado.toString(),
      facturadoCop: totalFacturado.toString(),
      entidades: entidadesUnicas.size,
      proveedoresJuridicos: proveedores.length,
      contratosPersonaNatural,
      municipios: territorio.length,
    },
    advertencias,
  };

  return { meta, contratos, proveedores, territorio, flujo, semanas };
}

function ordenarClaves(valor: unknown): unknown {
  if (Array.isArray(valor)) {
    return valor.map(ordenarClaves);
  }
  if (valor !== null && typeof valor === "object") {
    const obj = valor as Record<string, unknown>;
    const ordenado: Record<string, unknown> = {};
    for (const k of Object.keys(obj).sort()) {
      ordenado[k] = ordenarClaves(obj[k]);
    }
    return ordenado;
  }
  return valor;
}

export function serializarDeterminista(valor: unknown): string {
  const texto = JSON.stringify(ordenarClaves(valor), null, 2).replace(
    /\[\n((?:[ ]+"[^"\n]+",?\n)+)[ ]+\]/g,
    (match, contenido: string) => {
      const elementos = contenido
        .trim()
        .split(/\n/)
        .map((l) => l.trim().replace(/,$/, ""));
      const linea = `[${elementos.join(", ")}]`;
      return linea.length <= 72 ? linea : match;
    },
  );
  return `${texto}\n`;
}
