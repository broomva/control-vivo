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
  valor_del_contrato?: string | null;
  valor_facturado?: string | null;
  valor_pagado?: string | null;
  presupuesto_general_de_la_nacion_pgn?: string | null;
  sistema_general_de_participaciones?: string | null;
  sistema_general_de_regal_as?: string | null;
  recursos_propios_alcald_as_gobernaciones_y_resguardos_ind_genas_?:
    | string
    | null;
  recursos_de_credito?: string | null;
  recursos_propios?: string | null;
}

export interface ProveedorSecopCrudo {
  codigo?: string | null;
  nit?: string | null;
  fecha_creacion?: string | null;
  codigo_categoria_principal?: string | null;
  descripcion_categoria_principal?: string | null;
  esta_activa?: string | null;
  es_entidad?: string | null;
  tipo_empresa?: string | null;
}

export interface RegistroRuesCrudo {
  codigo_camara?: string | null;
  matricula?: string | null;
  numero_identificacion?: string | null;
  nit?: string | null;
  digito_verificacion?: string | null;
  fecha_matricula?: string | null;
  fecha_actualizacion?: string | null;
  cod_ciiu_act_econ_pri?: string | null;
  estado_matricula?: string | null;
  ultimo_ano_renovado?: string | null;
  organizacion_juridica?: string | null;
  categoria_matricula?: string | null;
}

export interface SancionCruda {
  documento_contratista?: string | null;
  nombre_entidad?: string | null;
  numero_de_resolucion?: string | null;
  valor_sancion?: string | null;
  fecha_de_firmeza?: string | null;
  fecha_de_cargue?: string | null;
}

export interface FuenteMeta {
  id: string;
  nombre: string;
  publicador: string;
  url: string;
  filas: number;
}

export type MotivoAnonimizacion =
  | "persona_natural"
  | "declaraciones_contradictorias"
  | "sin_declaracion_verificada";

export interface IdentidadAnonimizada {
  nombresNormalizados: string[];
  documentos: string[];
}

export interface FugaPrivacidad {
  archivoEtiqueta: string;
  tipo: "nombre" | "documento";
  conteo: number;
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
    motivoAnonimizacion?: MotivoAnonimizacion;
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
  | "SIN_REGISTRO_ABIERTO"
  | "SANCION_PREVIA";

export type TipoFechaFuente = "registro" | "corte";

export interface SenalProveedor {
  codigo: CodigoSenalProveedor;
  detalle: string;
  fuente: string;
  fechaFuente: string;
  tipoFechaFuente: TipoFechaFuente;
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
  notaRegistro?: string | null;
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
    entidadesNit?: number;
    proveedoresJuridicos: number;
    contratosPersonaNatural: number;
    contratosDeclaracionesContradictorias: number;
    contratosSinDeclaracionVerificada: number;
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

/**
 * Redondea una cadena decimal no negativa a pesos enteros (mitad hacia arriba),
 * sin números JS ni flotantes. Rechaza números JS, negativos y cadenas mal formadas.
 */
export function pesosDesdeDecimal(valor: string | null | undefined): bigint {
  if (valor === null || valor === undefined) return 0n;
  if (typeof valor !== "string") {
    throw new Error(
      `Monto debe llegar como cadena decimal, nunca como ${typeof valor}`,
    );
  }
  const texto = valor.trim();
  if (!texto) return 0n;
  const m = /^(\d+)(?:\.(\d+))?$/.exec(texto);
  if (!m) {
    throw new Error(`Monto decimal inválido: "${texto}"`);
  }

  const parteEntera = BigInt(m[1]);
  const frac = m[2];
  if (!frac) return parteEntera;
  const primerDecimal = Number(frac[0]);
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

  const entidadNorm = normalizarClaveTexto(nombreEntidadCrudo ?? "");

  const candidatosDpto =
    dptoNorm && dptoNorm !== "NO DEFINIDO"
      ? (DIVIPOLA_POR_DPTO.get(dptoNorm) ?? [])
      : [];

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
    if (
      m.codigo === "76001" &&
      ` ${entidadNorm} `.includes(" CALI ") &&
      !entidadNorm.includes("CALIMA")
    ) {
      return { municipio: m, resueltoPorEntidad: true };
    }
  }

  for (const [dKey, capitalCodigo] of Object.entries(CAPITAL_POR_DPTO)) {
    if (
      entidadNorm.includes(`GOBERNACION DE ${dKey}`) ||
      entidadNorm.includes(`GOBERNACION DEL ${dKey}`)
    ) {
      const cap = municipioPorCodigo(capitalCodigo);
      if (cap) return { municipio: cap, resueltoPorEntidad: true };
    }
  }

  if (dptoNorm && CAPITAL_POR_DPTO[dptoNorm]) {
    const cap = municipioPorCodigo(CAPITAL_POR_DPTO[dptoNorm]);
    if (cap) return { municipio: cap, resueltoPorEntidad: true };
  }

  const bogota = municipioPorCodigo("11001");
  if (!bogota) {
    throw new Error("DIVIPOLA no contiene 11001");
  }
  return { municipio: bogota, resueltoPorEntidad: true };
}

/**
 * Política por defecto de negación para persona natural (Ley 1581 de 2012):
 * `objeto` es siempre `null` en todo contrato de persona natural.
 * Para persona jurídica conserva el texto truncado a 280 caracteres.
 */
export function normalizarObjeto(
  textoCrudo: string | null | undefined,
  esPersonaNatural: boolean,
): string | null {
  if (esPersonaNatural) return null;
  if (!textoCrudo) return null;
  const limpio = textoCrudo.replace(/\s+/g, " ").trim();
  if (!limpio) return null;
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

export interface IdentidadNitJuridico {
  crudo: string;
  base9: string;
  dv: number;
  conDv: string;
  conGuion: string;
}

/**
 * Función única de canonicalización de NIT societario colombiano (DIAN), usada
 * por todos los cruces (contratos, SECOP II proveedores, RUES y sanciones).
 *
 * Acepta 9 dígitos (`^[89]\d{8}$`), 10 dígitos (`base9 + dv`) o `base9-dv`.
 * Cuando llega un dígito de verificación (en el 10.º dígito, tras guion o en
 * `dvExplicito`), DEBE coincidir con `digitoVerificacionNit(base9)`; de lo
 * contrario se rechaza devolviendo `null` (nunca se descarta el 10.º dígito a ciegas).
 */
export function canonicalizarNitJuridico(
  valor: string | null | undefined,
  dvExplicito?: string | null,
): IdentidadNitJuridico | null {
  if (!valor) return null;
  const crudo = valor.trim();
  if (!crudo) return null;

  let base9: string;
  let dvEmbebido: number | null = null;

  const conGuionMatch = /^([89]\d{8})-(\d)$/.exec(crudo);
  if (conGuionMatch) {
    base9 = conGuionMatch[1];
    dvEmbebido = Number(conGuionMatch[2]);
  } else {
    const soloDigitos = /^([89]\d{8})(\d)?$/.exec(crudo);
    if (!soloDigitos) return null;
    base9 = soloDigitos[1];
    if (soloDigitos[2] !== undefined) {
      dvEmbebido = Number(soloDigitos[2]);
    }
  }

  const dvCalculado = digitoVerificacionNit(base9);
  if (dvEmbebido !== null && dvEmbebido !== dvCalculado) {
    return null;
  }

  if (dvExplicito !== undefined && dvExplicito !== null) {
    const dvTxt = dvExplicito.trim();
    if (dvTxt.length > 0) {
      if (!/^\d$/.test(dvTxt) || Number(dvTxt) !== dvCalculado) {
        return null;
      }
    }
  }

  return {
    crudo,
    base9,
    dv: dvCalculado,
    conDv: `${base9}${dvCalculado}`,
    conGuion: `${base9}-${dvCalculado}`,
  };
}

export function esNitPersonaJuridica(nit: string): boolean {
  return canonicalizarNitJuridico(nit) !== null;
}

export function variantesNitParaConsulta(nit: string): string[] {
  const identidad = canonicalizarNitJuridico(nit);
  if (!identidad) return [];
  return [...new Set([identidad.base9, identidad.conDv, identidad.conGuion])];
}

/** Verifica que una cadena sea una fecha de calendario real en formato `YYYY-MM-DD`. */
export function esFechaCalendarioIso(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const d = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === valor;
}

export function fechaRuesAIso(fecha: string | null | undefined): string | null {
  if (!fecha) return null;
  const s = fecha.trim();
  let iso: string | null = null;
  if (/^\d{8}$/.test(s)) {
    iso = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  } else {
    const m = /^(\d{4})[-/](\d{2})[-/](\d{2})/.exec(s);
    if (m) {
      iso = `${m[1]}-${m[2]}-${m[3]}`;
    }
  }
  if (!iso || iso < "1950-01-01" || !esFechaCalendarioIso(iso)) return null;
  return iso;
}

/**
 * Verdadero únicamente si `fechaInicioIso` cae estrictamente después de
 * (`fechaReferenciaIso - 12 meses`) y en o antes de `fechaReferenciaIso`.
 * Una matrícula posterior a la firma del primer contrato no satisface la regla.
 */
export function esMenosDe12MesesAntes(
  fechaInicioIso: string,
  fechaReferenciaIso: string,
): boolean {
  if (fechaInicioIso > fechaReferenciaIso) return false;
  const ref = new Date(`${fechaReferenciaIso}T00:00:00Z`);
  if (Number.isNaN(ref.getTime())) return false;
  const limite = new Date(ref.getTime());
  limite.setUTCFullYear(limite.getUTCFullYear() - 1);
  if (limite.getUTCMonth() !== ref.getUTCMonth()) {
    limite.setUTCDate(0);
  }
  return fechaInicioIso > limite.toISOString().slice(0, 10);
}

function parsearAnio(valor: string | null | undefined): number {
  if (!valor) return -1;
  const n = Number.parseInt(valor.trim(), 10);
  return Number.isFinite(n) ? n : -1;
}

export type ObligacionRegistroMercantil = "si" | "no" | "indeterminado";

export function notaSinDatoRegistro(fechaCorte: string): string {
  return `Sin registro mercantil en RUES abierto (Confecámaras, corte ${fechaCorte}).`;
}

/**
 * Formas jurídicas de persona jurídica explícitamente reconocidas en el RUES
 * abierto (claves normalizadas sin tildes ni puntuación). Cualquier valor fuera
 * de esta lista (p. ej. "NO ASIGNADO", "PERSONA NATURAL" o vacío) no autoriza
 * publicar nombre, documento ni objeto del contrato.
 */
export const ORGANIZACIONES_JURIDICAS_RUES_PERMITIDAS = new Set<string>([
  "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS",
  "SOCIEDAD ANONIMA",
  "SOCIEDAD LIMITADA",
  "SOCIEDAD EN COMANDITA SIMPLE",
  "SOCIEDAD EN COMANDITA POR ACCIONES",
  "SOCIEDAD COLECTIVA",
  "EMPRESA UNIPERSONAL",
  "SOCIEDAD EXTRANJERA",
  "OTRAS SOCIEDADES",
  "EMPRESAS INDUSTRIALES Y COMERCIALES DEL ESTADO",
  "CORPORACIONES",
  "FUNDACIONES",
  "ASOCIACIONES",
  "COOPERATIVAS",
  "ENTIDADES SIN ANIMO DE LUCRO",
  "CORPORACIONES ASOCIACIONES Y FUNDACIONES CREADAS PARA ADELANTAR ACTIVIDADES EN COMUNIDADES INDIGENAS",
  "ASOCIACIONES CORPORACIONES FUNDACIONES E INSTITUCIONES DE UTILIDAD COMUN GREMIALES DE BENEFICENCIA PROFESIONALES JUVENILES SOCIALES DEMOCRATICAS Y PARTICIPATIVAS CIVICAS Y COMUNITARIAS DE EGRESADOS DE REHABILITACION SOCIAL Y AYUDA A INDIGENTES Y CLUBES SOCIALES",
  "LAS DEMAS ORGANIZACIONES CIVILES CORPORACIONES FUNDACIONES",
]);

/**
 * Naturalezas societarias mercantiles en SECOP II (`tipo_empresa`, normalizado)
 * sujetas a matrícula mercantil en cámara de comercio (RUES).
 */
export const TIPOS_EMPRESA_MERCANTILES = new Set<string>([
  "SOCIEDAD POR ACCIONES SIMPLIFICADA",
  "SOCIEDAD ANONIMA ABIERTA COLOMBIANA",
  "SOCIEDAD ANONIMA CERRADA COLOMBIANA",
  "SOCIEDAD DE RESPONSABILIDAD LIMITADA COLOMBIANA",
  "EMPRESA UNIPERSONAL COLOMBIANA",
  "SOCIEDAD EN COMANDITA SIMPLE COLOMBIANA",
  "SOCIEDAD EN COMANDITA POR ACCIONES COLOMBIANA",
  "SOCIEDAD COLECTIVA COLOMBIANA",
  "SUCURSAL DE SOCIEDAD EXTRANJERA",
]);

/**
 * Naturalezas en SECOP II (`tipo_empresa`, normalizado) que no están obligadas
 * a matrícula mercantil: entidades estatales, organismos internacionales,
 * instituciones educativas, ESAL, patrimonios autónomos y estructuras plurales.
 */
export const TIPOS_EMPRESA_NO_MERCANTILES = new Set<string>([
  "ENTIDAD ESTATAL DE ACUERDO CON LA DEFINICION DEL DECRETO 1082 DE 2015",
  "OTRAS ENTIDADES PUBLICAS",
  "ENTIDADES SIN ANIMO DE LUCRO",
  "ASOCIACIONES",
  "CORPORACIONES",
  "FUNDACIONES",
  "COOPERATIVAS",
  "INSTITUCION DE EDUCACION SUPERIOR",
  "ORGANISMOS DE DERECHO INTERNACIONAL",
  "PATRIMONIOS AUTONOMOS",
  "UNION TEMPORAL",
  "CONSORCIO",
  "PERSONA NATURAL COLOMBIANA",
]);

const TIPOS_DOC_PERSONA_NATURAL = new Set<string>([
  "CEDULA DE CIUDADANIA",
  "CEDULA DE EXTRANJERIA",
  "TARJETA DE IDENTIDAD",
  "PASAPORTE",
  "PERMISO POR PROTECCION TEMPORAL",
]);

const RUES_ORG_NO_MERCANTIL =
  /SIN [AÁ]NIMO DE LUCRO|ENTIDAD.*P[UÚ]BLICA|CORPORACI[OÓ]N|FUNDACI[OÓ]N|ASOCIACI[OÓ]N|COOPERATIVA|COMUNIDADES IND[IÍ]GENAS/i;

function esFilaRuesPersonaNatural(fila: RegistroRuesCrudo): boolean {
  return (
    /PERSONA NATURAL/i.test(String(fila.organizacion_juridica ?? "")) ||
    /PERSONA NATURAL/i.test(String(fila.categoria_matricula ?? ""))
  );
}

function esFilaRuesCorporativaLimpia(fila: RegistroRuesCrudo): boolean {
  if (esFilaRuesPersonaNatural(fila)) return false;
  const org = normalizarClaveTexto(String(fila.organizacion_juridica ?? ""));
  return org.length > 0 && ORGANIZACIONES_JURIDICAS_RUES_PERMITIDAS.has(org);
}

export type DecisionIdentidad =
  | {
      publicar: true;
      base9: string;
      nitCanonico: string;
    }
  | {
      publicar: false;
      motivoAnonimizacion: MotivoAnonimizacion;
    };

/**
 * Decisión única de publicación por identidad de proveedor (código de proveedor
 * + documento normalizado). No existe ruta de publicación por `tipo_empresa` ni
 * por `es_entidad` ni por rol de comprador.
 *
 * Un proveedor se publica únicamente si se cumplen AMBAS condiciones:
 *  (i)  existe al menos una fila RUES para ese documento exacto con
 *       `organizacion_juridica` en `ORGANIZACIONES_JURIDICAS_RUES_PERMITIDAS` y
 *       `categoria_matricula` distinta de persona natural;
 *  (ii) NINGUNA fila en ninguna fuente para esa identidad (tipo de documento en
 *       cualquier contrato, `tipo_empresa` en cualquier cuenta SECOP II, o
 *       cualquier fila RUES) declara ni implica persona natural ni un tipo de
 *       documento distinto de NIT.
 *
 * Cualquier contradicción anonimiza la identidad en todos sus contratos con
 * motivo `"declaraciones_contradictorias"`. Sin fila RUES societaria limpia:
 * `"persona_natural"` si alguna fuente declara persona natural, o
 * `"sin_declaracion_verificada"` en caso contrario.
 */
export function evaluarDecisionIdentidad(entrada: {
  tiposDocContratos: readonly string[];
  identidadNit: IdentidadNitJuridico | null;
  nitCanonico: string | null;
  ruesMarcaNaturalCrudo: boolean;
  filasRues: readonly RegistroRuesCrudo[];
  filasSecop: readonly ProveedorSecopCrudo[];
}): DecisionIdentidad {
  const tieneRuesCorporativaLimpia =
    entrada.identidadNit !== null &&
    entrada.filasRues.some(esFilaRuesCorporativaLimpia);

  const contratoDeclaraNatural = entrada.tiposDocContratos.some((t) =>
    TIPOS_DOC_PERSONA_NATURAL.has(normalizarClaveTexto(t)),
  );
  const contratoNoEsNit = entrada.tiposDocContratos.some(
    (t) => t.trim() !== "NIT",
  );
  const ruesDeclaraNatural =
    entrada.ruesMarcaNaturalCrudo ||
    entrada.filasRues.some(esFilaRuesPersonaNatural);
  const secopDeclaraNatural = entrada.filasSecop.some(
    (f) =>
      normalizarClaveTexto(String(f.tipo_empresa ?? "")) ===
      "PERSONA NATURAL COLOMBIANA",
  );

  const algunaFuenteNatural =
    contratoDeclaraNatural || ruesDeclaraNatural || secopDeclaraNatural;
  const condicionSinContradiccion = !algunaFuenteNatural && !contratoNoEsNit;

  if (
    tieneRuesCorporativaLimpia &&
    condicionSinContradiccion &&
    entrada.identidadNit &&
    entrada.nitCanonico
  ) {
    return {
      publicar: true,
      base9: entrada.identidadNit.base9,
      nitCanonico: entrada.nitCanonico,
    };
  }

  if (tieneRuesCorporativaLimpia && !condicionSinContradiccion) {
    return {
      publicar: false,
      motivoAnonimizacion: "declaraciones_contradictorias",
    };
  }

  if (algunaFuenteNatural) {
    return {
      publicar: false,
      motivoAnonimizacion: "persona_natural",
    };
  }

  return {
    publicar: false,
    motivoAnonimizacion: "sin_declaracion_verificada",
  };
}

const NOMBRES_GENERICOS_SECOP = new Set<string>([
  "PERSONA NATURAL",
  "NO DEFINIDO",
  "SIN DESCRIPCION",
  "NO APLICA",
]);

/**
 * Lista cerrada de los 18 archivos de datos conocidos del corte. Solo estos
 * nombres pueden aparecer en diagnósticos; cualquier otro archivo se reporta
 * únicamente por su posición en la lista ordenada (`archivo#N`).
 */
export const ARCHIVOS_DATOS_CONOCIDOS = new Set<string>([
  "adiciones.json",
  "cdp.json",
  "competencia.json",
  "contratos.json",
  "entregas.json",
  "facturas.json",
  "flujo.json",
  "garantias.json",
  "inversion.json",
  "meta.json",
  "necesidad.json",
  "pagos.json",
  "proveedores.json",
  "reproduccion.json",
  "sanciones.json",
  "semanas.json",
  "suspensiones.json",
  "territorio.json",
]);

export function etiquetaSeguraArchivo(
  archivo: string,
  indiceUno: number,
): string {
  return ARCHIVOS_DATOS_CONOCIDOS.has(archivo)
    ? archivo
    : `archivo#${indiceUno}`;
}

const ARCHIVOS_CON_ENTIDAD_CONTRATANTE = new Set<string>([
  "contratos.json",
  "flujo.json",
  "reproduccion.json",
  "sanciones.json",
  "inversion.json",
  "competencia.json",
]);

function esRutaValorEntidadContratantePermitida(
  archivo: string,
  ruta: string,
  valor: string,
  padre: Record<string, unknown> | undefined,
): boolean {
  if (
    archivo === "contratos.json" &&
    /^\[\d+\]\.entidad\.(nit|nombre)$/.test(ruta)
  ) {
    return true;
  }
  if (
    archivo === "flujo.json" &&
    /^nodos\[\d+\]\.(id|etiqueta)$/.test(ruta) &&
    padre?.capa === "entidad"
  ) {
    return true;
  }
  if (
    archivo === "flujo.json" &&
    /^enlaces\[\d+\]\.(origen|destino)$/.test(ruta) &&
    valor.startsWith("entidad:")
  ) {
    return true;
  }
  if (
    archivo === "reproduccion.json" &&
    /^porEntidad\[\d+\]\.(nit|nombre)$/.test(ruta)
  ) {
    return true;
  }
  if (
    (archivo === "sanciones.json" ||
      archivo === "inversion.json" ||
      archivo === "competencia.json") &&
    (/(?:^|\.)entidad(?:\.(?:nit|nombre))?$/.test(ruta) ||
      /(?:^|\.)nombreEntidad$/.test(ruta) ||
      /^secopI\.entidades(?:Contratistas|Emisoras)\[\d+\]\.(?:nit|nombre)$/.test(
        ruta,
      ) ||
      /^registrosSecopII\.porEntidad(?:ComoProveedor|Creadora)\[\d+\]\.referencia$/.test(
        ruta,
      ))
  ) {
    return true;
  }
  return false;
}

/**
 * Redacta únicamente los VALORES de cadena en rutas explícitas de entidad
 * contratante de los 6 archivos conocidos, conservando intactas TODAS las
 * claves JSON, números y demás valores para el escaneo de texto crudo.
 */
function redactarSoloValoresEntidadContratante(
  archivo: string,
  valor: unknown,
  ruta = "",
  padre?: Record<string, unknown>,
): unknown {
  if (typeof valor === "string") {
    return esRutaValorEntidadContratantePermitida(archivo, ruta, valor, padre)
      ? ""
      : valor;
  }
  if (Array.isArray(valor)) {
    return valor.map((item, i) =>
      redactarSoloValoresEntidadContratante(archivo, item, `${ruta}[${i}]`),
    );
  }
  if (valor && typeof valor === "object") {
    const obj = valor as Record<string, unknown>;
    const salida: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      salida[k] = redactarSoloValoresEntidadContratante(
        archivo,
        v,
        ruta ? `${ruta}.${k}` : k,
        obj,
      );
    }
    return salida;
  }
  return valor;
}

function compilarPatronDocumento(digitos: string): RegExp {
  const cuerpo = digitos.split("").join("[.\\s,\\-]*");
  return new RegExp(`(?<!\\d)${cuerpo}(?!\\d)`);
}

function prepararTextosEscaneoArchivo(
  archivo: string,
  contenido: unknown,
): string[] {
  if (typeof contenido === "string") {
    if (ARCHIVOS_CON_ENTIDAD_CONTRATANTE.has(archivo)) {
      try {
        const parsed = JSON.parse(contenido) as unknown;
        return [
          JSON.stringify(
            redactarSoloValoresEntidadContratante(archivo, parsed),
          ),
        ];
      } catch {
        return [contenido];
      }
    }
    // Para archivos no exentos, escanear el texto crudo literal Y su forma JSON
    // decodificada (si es JSON válido) para cubrir escapes \uXXXX, claves y números.
    const textos = [contenido];
    try {
      const decodificado = JSON.stringify(JSON.parse(contenido));
      if (decodificado !== contenido) textos.push(decodificado);
    } catch {
      // No es JSON: el texto crudo ya está incluido.
    }
    return textos;
  }

  if (ARCHIVOS_CON_ENTIDAD_CONTRATANTE.has(archivo)) {
    return [
      JSON.stringify(redactarSoloValoresEntidadContratante(archivo, contenido)),
    ];
  }
  return [JSON.stringify(contenido)];
}

/**
 * Escanea el TEXTO CRUDO de cada archivo (claves JSON, números, valores de
 * texto, separadores en documentos) y cada NOMBRE de archivo buscando nombres
 * normalizados (2+ palabras) o documentos de identidades anonimizadas,
 * omitiendo únicamente los valores de cadena de rutas explícitas de entidad
 * contratante en los 6 archivos conocidos.
 *
 * Los diagnósticos no incluyen ningún dato de entrada: solo la etiqueta segura
 * del archivo (nombre conocido o posición `archivo#N`), el tipo y el conteo.
 */
export function auditarPrivacidadSalida(
  archivos: Readonly<Record<string, unknown>>,
  identidadesAnonimizadas: readonly IdentidadAnonimizada[],
): FugaPrivacidad[] {
  const nombres = new Set<string>();
  const documentos = new Set<string>();
  for (const id of identidadesAnonimizadas) {
    for (const n of id.nombresNormalizados) {
      const norm = normalizarClaveTexto(n);
      if (
        norm.length >= 6 &&
        norm.split(" ").filter(Boolean).length >= 2 &&
        !NOMBRES_GENERICOS_SECOP.has(norm)
      ) {
        nombres.add(norm);
      }
    }
    for (const d of id.documentos) {
      const dig = d.replace(/\D/g, "");
      if (dig.length >= 6) documentos.add(dig);
    }
  }
  if (nombres.size === 0 && documentos.size === 0) return [];

  const listaNombres = [...nombres];
  const patronesDoc = [...documentos].map(compilarPatronDocumento);

  const fugas: FugaPrivacidad[] = [];
  const nombresOrdenados = Object.keys(archivos).sort();

  for (let i = 0; i < nombresOrdenados.length; i++) {
    const archivo = nombresOrdenados[i];
    const etiqueta = etiquetaSeguraArchivo(archivo, i + 1);
    const textosContenido = prepararTextosEscaneoArchivo(
      archivo,
      archivos[archivo],
    );
    // Incluir siempre el nombre del archivo en los textos escaneados (sin exenciones).
    const textos = [archivo, ...textosContenido];
    const textosNorm = textos.map((t) => normalizarClaveTexto(t));

    let hitsNombre = 0;
    for (const nombre of listaNombres) {
      if (textosNorm.some((tn) => tn.includes(nombre))) {
        hitsNombre += 1;
      }
    }
    if (hitsNombre > 0) {
      fugas.push({
        archivoEtiqueta: etiqueta,
        tipo: "nombre",
        conteo: hitsNombre,
      });
    }

    let hitsDoc = 0;
    for (const patron of patronesDoc) {
      if (textos.some((t) => patron.test(t))) {
        hitsDoc += 1;
      }
    }
    if (hitsDoc > 0) {
      fugas.push({
        archivoEtiqueta: etiqueta,
        tipo: "documento",
        conteo: hitsDoc,
      });
    }
  }

  return fugas;
}

/**
 * Exige que la auditoría de privacidad de salida sea vacía; en caso contrario
 * falla nombrando únicamente etiqueta segura de archivo, tipo y conteo (nunca
 * rutas JSON, claves, nombres desconocidos ni valores anonimizados).
 */
export function exigirPrivacidadSalida(
  archivos: Readonly<Record<string, unknown>>,
  identidadesAnonimizadas: readonly IdentidadAnonimizada[],
): void {
  const fugas = auditarPrivacidadSalida(archivos, identidadesAnonimizadas);
  if (fugas.length > 0) {
    const detalle = fugas
      .slice(0, 10)
      .map((f) => `${f.archivoEtiqueta} (${f.tipo}: ${f.conteo})`)
      .join("; ");
    throw new Error(
      `Fuga de privacidad detectada en ${fugas.length} archivo(s)/categoría(s) antes de publicar: ${detalle}`,
    );
  }
}

/**
 * Determina a partir de campos estructurados (sin listas de nombres) si un
 * proveedor jurídico está obligado a matrícula mercantil:
 * 1) Una forma jurídica verificada (`tipo_empresa` mercantil/no mercantil en
 *    SECOP II o `organizacion_juridica` en RUES) manda sobre el rol de
 *    comprador y sobre `es_entidad`: una SAS comercial sigue siendo "si"
 *    aunque también aparezca comprando o marcada `es_entidad = Sí`.
 * 2) Sin forma mercantil verificada, `es_entidad = Sí` clasifica como "no".
 * 3) Aparecer como entidad compradora en el corte sin forma jurídica
 *    verificada se trata como "indeterminado" (nota neutra, sin señal y sin
 *    exclusión silenciosa).
 */
export function obligacionRegistroMercantil(entrada: {
  esEntidadEnCorte: boolean;
  filasSecop: readonly ProveedorSecopCrudo[];
  filasRues: readonly RegistroRuesCrudo[];
}): ObligacionRegistroMercantil {
  let tieneMercantil = false;
  let tieneNoMercantil = false;
  for (const fila of entrada.filasSecop) {
    const tipo = normalizarClaveTexto(String(fila.tipo_empresa ?? ""));
    if (!tipo) continue;
    if (TIPOS_EMPRESA_MERCANTILES.has(tipo)) tieneMercantil = true;
    else if (TIPOS_EMPRESA_NO_MERCANTILES.has(tipo)) tieneNoMercantil = true;
  }

  if (tieneMercantil && !tieneNoMercantil) return "si";
  if (tieneNoMercantil && !tieneMercantil) return "no";

  const orgsRues = entrada.filasRues
    .map((r) => String(r.organizacion_juridica ?? "").trim())
    .filter(Boolean);
  if (orgsRues.length > 0) {
    if (orgsRues.every((org) => RUES_ORG_NO_MERCANTIL.test(org))) {
      return "no";
    }
    if (
      orgsRues.some(
        (org) =>
          !RUES_ORG_NO_MERCANTIL.test(org) && !/PERSONA NATURAL/i.test(org),
      )
    ) {
      return "si";
    }
  }

  if (!tieneMercantil) {
    for (const fila of entrada.filasSecop) {
      if (normalizarClaveTexto(String(fila.es_entidad ?? "")) === "SI") {
        return "no";
      }
    }
  }

  // El rol de comprador por sí solo (`esEntidadEnCorte`) o la ausencia de forma
  // jurídica verificada queda como "indeterminado" (nota neutra, sin señal).
  void entrada.esEntidadEnCorte;
  return "indeterminado";
}

/**
 * Selecciona determinísticamente la fila de referencia de RUES para mostrar
 * CIIU principal, estado y última renovación visible:
 * 1) último año renovado más alto,
 * 2) fecha de actualización más reciente,
 * 3) fecha de matrícula más reciente,
 * 4) desempate estable ascendente por (codigo_camara, matricula, ciiu, estado).
 */
export function seleccionarRegistroRuesVigente(
  filas: readonly RegistroRuesCrudo[],
): RegistroRuesCrudo | null {
  if (filas.length === 0) return null;
  const ordenadas = [...filas].sort((a, b) => {
    const renA = parsearAnio(a.ultimo_ano_renovado);
    const renB = parsearAnio(b.ultimo_ano_renovado);
    if (renB !== renA) return renB - renA;

    const actA = fechaRuesAIso(a.fecha_actualizacion) ?? "";
    const actB = fechaRuesAIso(b.fecha_actualizacion) ?? "";
    if (actB !== actA) return actB.localeCompare(actA);

    const fecA = fechaRuesAIso(a.fecha_matricula) ?? "";
    const fecB = fechaRuesAIso(b.fecha_matricula) ?? "";
    if (fecB !== fecA) return fecB.localeCompare(fecA);

    const camA = String(a.codigo_camara ?? "").trim();
    const camB = String(b.codigo_camara ?? "").trim();
    if (camA !== camB) return camA.localeCompare(camB);

    const matA = String(a.matricula ?? "").trim();
    const matB = String(b.matricula ?? "").trim();
    if (matA !== matB) return matA.localeCompare(matB);

    const ciiuA = String(a.cod_ciiu_act_econ_pri ?? "").trim();
    const ciiuB = String(b.cod_ciiu_act_econ_pri ?? "").trim();
    if (ciiuA !== ciiuB) return ciiuA.localeCompare(ciiuB);

    return String(a.estado_matricula ?? "")
      .trim()
      .localeCompare(String(b.estado_matricula ?? "").trim());
  });
  return ordenadas[0] ?? null;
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
  const diaSemana = (fecha.getUTCDay() + 6) % 7;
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

    acumularNodo("orden", ordenId, ordenEtiqueta, valor);
    acumularEnlace(ordenId, entidadId, valor);

    acumularNodo("entidad", entidadId, entidadEtiqueta, valor);
    acumularEnlace(entidadId, modalidadId, valor);

    acumularNodo("modalidad", modalidadId, modalidadEtiqueta, valor);
    acumularEnlace(modalidadId, tipoId, valor);

    acumularNodo("tipo", tipoId, tipoEtiqueta, valor);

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
  archivosAdicionales?: Readonly<Record<string, unknown>>;
}

function resolverIdentidadRues(
  r: RegistroRuesCrudo,
): IdentidadNitJuridico | null {
  const idNum = canonicalizarNitJuridico(
    r.numero_identificacion,
    r.digito_verificacion,
  );
  const idNit = canonicalizarNitJuridico(r.nit, r.digito_verificacion);
  // Rechazar filas contradictorias donde numero_identificacion y nit apuntan a empresas distintas.
  if (idNum && idNit && idNum.base9 !== idNit.base9) {
    return null;
  }
  return idNum ?? idNit ?? null;
}

export function construirInstantaneaConIdentidades(
  entrada: EntradaInstantanea,
): {
  instantanea: InstantaneaSismo;
  identidadesAnonimizadas: IdentidadAnonimizada[];
} {
  // Índice RUES: (a) por documento crudo para detectar PERSONA NATURAL antes de clasificar,
  // (b) por base9 canónica validada para los cruces de persona jurídica.
  const ruesPersonaNaturalCrudo = new Set<string>();
  const ruesPorBase9 = new Map<string, RegistroRuesCrudo[]>();

  for (const r of entrada.registrosRues) {
    const esPnRues = esFilaRuesPersonaNatural(r);
    const docNum = String(r.numero_identificacion ?? "").trim();
    const docNit = String(r.nit ?? "").trim();
    if (esPnRues) {
      if (docNum) ruesPersonaNaturalCrudo.add(docNum);
      if (docNit) ruesPersonaNaturalCrudo.add(docNit);
    }

    const identidad = resolverIdentidadRues(r);
    if (!identidad) continue;
    if (esPnRues) {
      ruesPersonaNaturalCrudo.add(identidad.base9);
    }
    const lista = ruesPorBase9.get(identidad.base9) ?? [];
    lista.push(r);
    ruesPorBase9.set(identidad.base9, lista);
  }

  // Índice SECOP II proveedores antes de emitir contratos para resolver identidad
  // únicamente con evidencia positiva de forma jurídica.
  const secopPorBase9 = new Map<string, ProveedorSecopCrudo[]>();
  const secopPorCodigo = new Map<string, ProveedorSecopCrudo[]>();
  for (const p of entrada.proveedoresSecop) {
    const idSecop = canonicalizarNitJuridico(p.nit);
    if (idSecop) {
      const lista = secopPorBase9.get(idSecop.base9) ?? [];
      lista.push(p);
      secopPorBase9.set(idSecop.base9, lista);
    }
    const cod = String(p.codigo ?? "").trim();
    if (cod) {
      const lista = secopPorCodigo.get(cod) ?? [];
      lista.push(p);
      secopPorCodigo.set(cod, lista);
    }
  }

  function filasSecopVerificadas(
    base9: string,
    codigos: Iterable<string>,
  ): ProveedorSecopCrudo[] {
    const candidatos: ProveedorSecopCrudo[] = [
      ...(secopPorBase9.get(base9) ?? []),
    ];
    if (candidatos.length === 0) {
      for (const cod of codigos) {
        for (const fila of secopPorCodigo.get(cod) ?? []) {
          const nitFila = String(fila.nit ?? "").trim();
          if (!nitFila) continue;
          const idFila = canonicalizarNitJuridico(nitFila);
          // Rechazar si el NIT del registro de respaldo no coincide con base9
          if (idFila && idFila.base9 === base9) {
            candidatos.push(fila);
          }
        }
      }
    }
    return candidatos;
  }

  // Orden estable por id_contrato antes de resolver identidades y asignar IDs opacos pn-XXXX.
  const crudosOrdenados = [...entrada.contratosCrudos].sort((a, b) =>
    String(a.id_contrato).localeCompare(String(b.id_contrato)),
  );

  // Tabla única de decisión por identidad de proveedor (código de proveedor + documento normalizado).
  // Dos contratos que compartan código de proveedor (no vacío) o documento normalizado pertenecen
  // a la misma identidad; una sola decisión rige todos sus contratos, proveedores, señales y salidas.
  const padreUf = crudosOrdenados.map((_, i) => i);
  const buscarRaiz = (x: number): number => {
    let r = x;
    while (padreUf[r] !== r) r = padreUf[r];
    let cur = x;
    while (padreUf[cur] !== r) {
      const sig = padreUf[cur];
      padreUf[cur] = r;
      cur = sig;
    }
    return r;
  };
  const unir = (a: number, b: number) => {
    const ra = buscarRaiz(a);
    const rb = buscarRaiz(b);
    if (ra !== rb) padreUf[Math.max(ra, rb)] = Math.min(ra, rb);
  };

  const primerIdxPorDocNorm = new Map<string, number>();
  const primerIdxPorCodProv = new Map<string, number>();
  for (let i = 0; i < crudosOrdenados.length; i++) {
    const r = crudosOrdenados[i];
    const docCrudo = String(r.documento_proveedor ?? "").trim();
    const idNit = canonicalizarNitJuridico(docCrudo);
    const docNorm = idNit
      ? `nit:${idNit.base9}`
      : docCrudo.replace(/\D/g, "")
        ? `doc:${docCrudo.replace(/\D/g, "")}`
        : "";
    if (docNorm) {
      const prev = primerIdxPorDocNorm.get(docNorm);
      if (prev !== undefined) unir(prev, i);
      else primerIdxPorDocNorm.set(docNorm, i);
    }
    const codProv = String(r.codigo_proveedor ?? "").trim();
    if (codProv) {
      const prev = primerIdxPorCodProv.get(codProv);
      if (prev !== undefined) unir(prev, i);
      else primerIdxPorCodProv.set(codProv, i);
    }
  }

  const gruposPorRaiz = new Map<number, number[]>();
  for (let i = 0; i < crudosOrdenados.length; i++) {
    const raiz = buscarRaiz(i);
    const lista = gruposPorRaiz.get(raiz) ?? [];
    lista.push(i);
    gruposPorRaiz.set(raiz, lista);
  }

  const decisionPorContrato = new Map<string, DecisionIdentidad>();
  const identidadesAnonimizadas: IdentidadAnonimizada[] = [];
  const nombresAnonimizadosNorm = new Set<string>();
  const docsAnonimizados = new Set<string>();

  for (const indices of gruposPorRaiz.values()) {
    const tiposDocContratos: string[] = [];
    const codigosGrupo = new Set<string>();
    const bases9Grupo = new Set<string>();
    let primeraIdentidadNit: IdentidadNitJuridico | null = null;
    let primerNitCrudo: string | null = null;
    let ruesMarcaNaturalCrudo = false;

    for (const idx of indices) {
      const r = crudosOrdenados[idx];
      const td = String(r.tipodocproveedor ?? "").trim();
      const docCrudo = String(r.documento_proveedor ?? "").trim();
      const codProv = String(r.codigo_proveedor ?? "").trim();
      tiposDocContratos.push(td);
      if (codProv) codigosGrupo.add(codProv);
      if (docCrudo && ruesPersonaNaturalCrudo.has(docCrudo)) {
        ruesMarcaNaturalCrudo = true;
      }
      const idNit = canonicalizarNitJuridico(docCrudo);
      if (idNit) {
        bases9Grupo.add(idNit.base9);
        if (ruesPersonaNaturalCrudo.has(idNit.base9)) {
          ruesMarcaNaturalCrudo = true;
        }
        if (!primeraIdentidadNit) {
          primeraIdentidadNit = idNit;
          primerNitCrudo = docCrudo;
        }
      }
    }

    // Recolectar TODAS las filas RUES y SECOP II asociadas a la identidad.
    const filasRuesGrupo: RegistroRuesCrudo[] = [];
    const filasSecopGrupo: ProveedorSecopCrudo[] = [];
    const secopVistos = new Set<ProveedorSecopCrudo>();
    for (const b9 of bases9Grupo) {
      for (const f of ruesPorBase9.get(b9) ?? []) filasRuesGrupo.push(f);
      for (const f of filasSecopVerificadas(b9, codigosGrupo)) {
        if (!secopVistos.has(f)) {
          secopVistos.add(f);
          filasSecopGrupo.push(f);
        }
      }
    }
    // También revisar filas SECOP vinculadas por codigo_proveedor (p. ej. si el contrato tenía CC pero la cuenta SECOP existe).
    for (const cod of codigosGrupo) {
      for (const f of secopPorCodigo.get(cod) ?? []) {
        if (!secopVistos.has(f)) {
          secopVistos.add(f);
          filasSecopGrupo.push(f);
        }
      }
    }

    // Si una identidad agrupa más de un NIT base9 distinto, no es una identidad limpia única -> anonimizar.
    const identidadUnica = bases9Grupo.size === 1 ? primeraIdentidadNit : null;
    const decision = evaluarDecisionIdentidad({
      tiposDocContratos,
      identidadNit: identidadUnica,
      nitCanonico: primerNitCrudo,
      ruesMarcaNaturalCrudo,
      filasRues: filasRuesGrupo,
      filasSecop: filasSecopGrupo,
    });

    const nombresGrupo = new Set<string>();
    const docsGrupo = new Set<string>();
    for (const idx of indices) {
      const r = crudosOrdenados[idx];
      const id = String(r.id_contrato).trim();
      decisionPorContrato.set(id, decision);
      if (!decision.publicar) {
        const nombreNorm = normalizarClaveTexto(
          String(r.proveedor_adjudicado ?? ""),
        );
        if (
          nombreNorm.length >= 6 &&
          nombreNorm.split(" ").filter(Boolean).length >= 2 &&
          !NOMBRES_GENERICOS_SECOP.has(nombreNorm)
        ) {
          nombresGrupo.add(nombreNorm);
          nombresAnonimizadosNorm.add(nombreNorm);
        }
        const docCrudo = String(r.documento_proveedor ?? "").trim();
        const soloDigitos = docCrudo.replace(/\D/g, "");
        if (soloDigitos.length >= 6) {
          docsGrupo.add(soloDigitos);
          docsAnonimizados.add(soloDigitos);
        }
        const idNit = canonicalizarNitJuridico(docCrudo);
        if (idNit) {
          docsGrupo.add(idNit.base9);
          docsGrupo.add(idNit.conDv);
          docsAnonimizados.add(idNit.base9);
          docsAnonimizados.add(idNit.conDv);
        }
      }
    }
    if (!decision.publicar && (nombresGrupo.size > 0 || docsGrupo.size > 0)) {
      identidadesAnonimizadas.push({
        nombresNormalizados: [...nombresGrupo].sort(),
        documentos: [...docsGrupo].sort(),
      });
    }
  }

  let secuenciaPn = 0;
  let resueltosPorEntidad = 0;
  let noNitNoCc = 0;
  let nitAnonimizado = 0;

  const contratos: ContratoInstantanea[] = [];
  const codigosProveedorPorBase9 = new Map<string, Set<string>>();

  for (const r of crudosOrdenados) {
    const id = String(r.id_contrato).trim();
    const firmadoEn = String(r.fecha_de_firma ?? "").slice(0, 10);
    const tipoDoc = String(r.tipodocproveedor ?? "").trim();
    const codProv = String(r.codigo_proveedor ?? "").trim();

    const decision = decisionPorContrato.get(id);
    if (!decision) {
      throw new Error(`Sin decisión de identidad para contrato ${id}`);
    }

    if (tipoDoc === "NIT" && !decision.publicar) {
      nitAnonimizado += 1;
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
    if (decision.publicar) {
      const nombre = String(r.proveedor_adjudicado ?? "").trim() || null;
      proveedor = { tipo: "juridica", id: decision.nitCanonico, nombre };
      if (codProv) {
        const set = codigosProveedorPorBase9.get(decision.base9) ?? new Set();
        set.add(codProv);
        codigosProveedorPorBase9.set(decision.base9, set);
      }
    } else {
      secuenciaPn += 1;
      proveedor = {
        tipo: "natural",
        id: `pn-${String(secuenciaPn).padStart(4, "0")}`,
        nombre: null,
        motivoAnonimizacion: decision.motivoAnonimizacion,
      };
    }

    const objeto = normalizarObjeto(r.objeto_del_contrato, !decision.publicar);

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

  // Si el nombre o documento de un proveedor anonimizado aparece en el objeto de
  // otro contrato, se anula ese objeto para evitar fugas cruzadas (Ley 1581).
  let objetosAnuladosPorPrivacidad = 0;
  if (nombresAnonimizadosNorm.size > 0 || docsAnonimizados.size > 0) {
    for (const c of contratos) {
      if (!c.objeto) continue;
      const objNorm = normalizarClaveTexto(c.objeto);
      const objDigitos = c.objeto.replace(/\D/g, " ");
      let fuga = false;
      for (const nombre of nombresAnonimizadosNorm) {
        if (objNorm.includes(nombre)) {
          fuga = true;
          break;
        }
      }
      if (!fuga) {
        for (const doc of docsAnonimizados) {
          if (objDigitos.includes(doc)) {
            fuga = true;
            break;
          }
        }
      }
      if (fuga) {
        c.objeto = null;
        objetosAnuladosPorPrivacidad += 1;
      }
    }
  }

  // Índice de sanciones por base9 canónica
  const sancionesPorBase9 = new Map<string, SancionCruda[]>();
  for (const s of entrada.sanciones) {
    const idSan = canonicalizarNitJuridico(s.documento_contratista);
    if (!idSan) continue;
    const lista = sancionesPorBase9.get(idSan.base9) ?? [];
    lista.push(s);
    sancionesPorBase9.set(idSan.base9, lista);
  }

  // Agregación de proveedores jurídicos agrupada por base9 canónica
  const provAcum = new Map<
    string,
    {
      base9: string;
      nit: string;
      nombre: string;
      contratos: number;
      valor: bigint;
      pagado: bigint;
      primeraFirma: string;
    }
  >();

  for (const c of contratos) {
    const decision = decisionPorContrato.get(c.id);
    if (!decision || !decision.publicar) continue;
    const prev = provAcum.get(decision.base9);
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
      provAcum.set(decision.base9, {
        base9: decision.base9,
        nit: decision.nitCanonico,
        nombre: c.proveedor.nombre ?? decision.nitCanonico,
        contratos: 1,
        valor: BigInt(c.valorCop),
        pagado: BigInt(c.pagadoCop),
        primeraFirma: c.firmadoEn,
      });
    }
  }

  // NIT de entidades contratantes presentes en el propio corte (base9 canónica).
  const entidadesEnCorteBase9 = new Set<string>();
  for (const c of contratos) {
    const idEnt = canonicalizarNitJuridico(c.entidad.nit);
    if (idEnt) entidadesEnCorteBase9.add(idEnt.base9);
  }

  const fechaExtraccion =
    fechaRuesAIso(entrada.extraidoEn) ??
    fechaRuesAIso(entrada.corteDatos) ??
    entrada.corteDatos;

  const proveedores: ProveedorInstantanea[] = [...provAcum.values()]
    .map((p) => {
      const candidatosSecop = filasSecopVerificadas(
        p.base9,
        codigosProveedorPorBase9.get(p.base9) ?? [],
      );

      const fechasSecop = candidatosSecop
        .map((f) => String(f.fecha_creacion ?? "").slice(0, 10))
        .filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f))
        .sort();
      const secopRegistradoEn = fechasSecop[0] ?? null;

      const filasRues = ruesPorBase9.get(p.base9) ?? [];
      const filaVigente = seleccionarRegistroRuesVigente(filasRues);

      // Fecha de matrícula más antigua entre cámaras (evita falsos positivos por traslado de domicilio)
      const filasConMatricula = filasRues
        .map((fila) => ({ fila, fecha: fechaRuesAIso(fila.fecha_matricula) }))
        .filter(
          (x): x is { fila: RegistroRuesCrudo; fecha: string } =>
            x.fecha !== null,
        )
        .sort((a, b) => a.fecha.localeCompare(b.fecha));
      const ruesMatriculadoEn = filasConMatricula[0]?.fecha ?? null;
      const fechaFilaMatricula = fechaRuesAIso(
        filasConMatricula[0]?.fila.fecha_actualizacion,
      );

      // La fecha de actualización de la nota de renovación proviene de la misma fila que el año mostrado.
      const fechaActVigente = fechaRuesAIso(filaVigente?.fecha_actualizacion);

      const ciiu = filaVigente?.cod_ciiu_act_econ_pri
        ? String(filaVigente.cod_ciiu_act_econ_pri).trim()
        : null;
      const estadoMatricula = filaVigente?.estado_matricula
        ? String(filaVigente.estado_matricula).trim()
        : null;
      const ultimoAnoParsed = parsearAnio(filaVigente?.ultimo_ano_renovado);
      const ultimoAnoRenovado = ultimoAnoParsed >= 0 ? ultimoAnoParsed : null;

      const obligacion = obligacionRegistroMercantil({
        esEntidadEnCorte: entidadesEnCorteBase9.has(p.base9),
        filasSecop: candidatosSecop,
        filasRues,
      });

      const senales: SenalProveedor[] = [];
      let notaRegistro: string | null = null;

      if (secopRegistradoEn && secopRegistradoEn >= FECHA_SISMO) {
        senales.push({
          codigo: "REGISTRO_SECOP_POSTERIOR",
          detalle: `Registrado en SECOP II el ${secopRegistradoEn}, en o después de la fecha del sismo (${FECHA_SISMO}).`,
          fuente: "qmzu-gj57",
          fechaFuente: fechaExtraccion,
          tipoFechaFuente: "corte",
        });
      }

      if (filasRues.length === 0) {
        if (obligacion === "si") {
          senales.push({
            codigo: "SIN_REGISTRO_ABIERTO",
            detalle:
              "NIT de sociedad mercantil no encontrado en el registro mercantil abierto de Confecámaras; esto no constituye prueba de irregularidad.",
            fuente: "c82u-588k",
            fechaFuente: fechaExtraccion,
            tipoFechaFuente: "corte",
          });
        } else if (obligacion === "indeterminado") {
          notaRegistro = notaSinDatoRegistro(fechaExtraccion);
        }
      } else {
        if (ultimoAnoRenovado !== null) {
          notaRegistro = fechaActVigente
            ? `Última renovación visible en el registro abierto: ${ultimoAnoRenovado} (actualizado ${fechaActVigente}).`
            : `Última renovación visible en el registro abierto: ${ultimoAnoRenovado} (corte ${fechaExtraccion}).`;
        }

        if (
          ruesMatriculadoEn &&
          p.primeraFirma &&
          esMenosDe12MesesAntes(ruesMatriculadoEn, p.primeraFirma)
        ) {
          senales.push({
            codigo: "EMPRESA_RECIENTE",
            detalle: `Matrícula en RUES abierto del ${ruesMatriculadoEn}, menos de 12 meses antes de su primer contrato en el conjunto (${p.primeraFirma}).`,
            fuente: "c82u-588k",
            fechaFuente: fechaFilaMatricula ?? fechaExtraccion,
            tipoFechaFuente: fechaFilaMatricula ? "registro" : "corte",
          });
        }
      }

      const sancionesProveedor = sancionesPorBase9.get(p.base9) ?? [];
      const sancionesUnicas = new Set<string>();
      const fechasSancion: string[] = [];
      for (const s of sancionesProveedor) {
        sancionesUnicas.add(
          `${s.numero_de_resolucion ?? ""}|${s.fecha_de_firmeza ?? ""}|${s.valor_sancion ?? ""}`,
        );
        const fCargue =
          fechaRuesAIso(s.fecha_de_cargue) ?? fechaRuesAIso(s.fecha_de_firmeza);
        if (fCargue) fechasSancion.push(fCargue);
      }
      if (sancionesUnicas.size > 0) {
        fechasSancion.sort();
        const fechaFilaSancion = fechasSancion.at(-1) ?? null;
        senales.push({
          codigo: "SANCION_PREVIA",
          detalle: `Registra ${sancionesUnicas.size} sanción(es) en el registro de Multas y Sanciones de SECOP I.`,
          fuente: "4n4q-k399",
          fechaFuente: fechaFilaSancion ?? fechaExtraccion,
          tipoFechaFuente: fechaFilaSancion ? "registro" : "corte",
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
        notaRegistro,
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

  const flujo = construirFlujo(contratos);

  let totalValor = 0n;
  let totalPagado = 0n;
  let totalFacturado = 0n;
  const entidadesUnicas = new Set<string>();
  const nitsEntidadUnicos = new Set<string>();
  let contratosPersonaNatural = 0;
  let contratosDeclaracionesContradictorias = 0;
  let contratosSinDeclaracionVerificada = 0;
  for (const c of contratos) {
    totalValor += BigInt(c.valorCop);
    totalPagado += BigInt(c.pagadoCop);
    totalFacturado += BigInt(c.facturadoCop);
    entidadesUnicas.add(c.entidad.nombre);
    const idEnt = canonicalizarNitJuridico(c.entidad.nit);
    if (idEnt) nitsEntidadUnicos.add(idEnt.base9);
    if (c.proveedor.tipo === "natural") {
      if (c.proveedor.motivoAnonimizacion === "declaraciones_contradictorias") {
        contratosDeclaracionesContradictorias += 1;
      } else if (
        c.proveedor.motivoAnonimizacion === "sin_declaracion_verificada"
      ) {
        contratosSinDeclaracionVerificada += 1;
      } else {
        contratosPersonaNatural += 1;
      }
    }
  }

  const advertencias: string[] = [...(entrada.advertenciasExtra ?? [])];
  if (
    entidadesUnicas.size > 0 &&
    entidadesUnicas.size !== nitsEntidadUnicos.size
  ) {
    advertencias.push(
      `El conjunto reúne ${entidadesUnicas.size} unidades contratantes (${nitsEntidadUnicos.size} NIT), porque varias dependencias y seccionales comparten el mismo NIT.`,
    );
  }
  if (resueltosPorEntidad > 0) {
    advertencias.push(
      `${resueltosPorEntidad} contratos llegaron de SECOP II con ciudad o departamento "No Definido" y se resolvieron al municipio oficial DIVIPOLA según el nombre o sede de la entidad contratante.`,
    );
  }
  if (nitAnonimizado > 0) {
    advertencias.push(
      `${nitAnonimizado} contratos registrados en SECOP II con tipo NIT se anonimizaron por no contar con forma societaria verificada sin contradicciones en el registro mercantil abierto (Ley 1581 de 2012).`,
    );
  }
  if (noNitNoCc > 0) {
    advertencias.push(
      `${noNitNoCc} contratos con tipo de documento del proveedor distinto de NIT y de cédula de ciudadanía se anonimizaron (Ley 1581 de 2012).`,
    );
  }
  const totalAnonimizados =
    contratosPersonaNatural +
    contratosDeclaracionesContradictorias +
    contratosSinDeclaracionVerificada;
  if (totalAnonimizados > 0) {
    advertencias.push(
      `La descripción del objeto se omite en ${totalAnonimizados} contratos de proveedores anonimizados (${contratosPersonaNatural} de persona natural declarada, ${contratosDeclaracionesContradictorias} con declaraciones contradictorias entre fuentes y ${contratosSinDeclaracionVerificada} sin declaración verificada en esta consulta; Ley 1581 de 2012).`,
    );
  }
  if (objetosAnuladosPorPrivacidad > 0) {
    advertencias.push(
      `${objetosAnuladosPorPrivacidad} contratos adicionales tuvieron su objeto omitido por mencionar el nombre o documento de un proveedor anonimizado (Ley 1581 de 2012).`,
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
      entidadesNit: nitsEntidadUnicos.size,
      proveedoresJuridicos: proveedores.length,
      contratosPersonaNatural,
      contratosDeclaracionesContradictorias,
      contratosSinDeclaracionVerificada,
      municipios: territorio.length,
    },
    advertencias,
  };

  // Auditoría obligatoria en el generador antes de devolver o escribir ningún archivo.
  exigirPrivacidadSalida(
    {
      ...(entrada.archivosAdicionales ?? {}),
      "meta.json": meta,
      "contratos.json": contratos,
      "proveedores.json": proveedores,
      "territorio.json": territorio,
      "flujo.json": flujo,
      "semanas.json": semanas,
    },
    identidadesAnonimizadas,
  );

  const instantanea: InstantaneaSismo = {
    meta,
    contratos,
    proveedores,
    territorio,
    flujo,
    semanas,
  };

  return {
    instantanea,
    identidadesAnonimizadas,
  };
}

export function construirInstantanea(
  entrada: EntradaInstantanea,
): InstantaneaSismo {
  return construirInstantaneaConIdentidades(entrada).instantanea;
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
