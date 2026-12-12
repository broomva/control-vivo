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
  cod_ciiu_act_econ_sec?: string | null;
  ciiu3?: string | null;
  ciiu4?: string | null;
  estado_matricula?: string | null;
  ultimo_ano_renovado?: string | null;
  organizacion_juridica?: string | null;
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
  | "SIN_REGISTRO_ABIERTO"
  | "SANCION_PREVIA"
  | "ACTIVIDAD_DISTINTA";

export interface SenalProveedor {
  codigo: CodigoSenalProveedor;
  detalle: string;
  fuente: string;
  fechaFuente: string;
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

export function fechaRuesAIso(fecha: string | null | undefined): string | null {
  if (!fecha) return null;
  const s = fecha.trim();
  let iso: string | null = null;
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
      iso = `${y}-${m}-${d}`;
    }
  } else {
    const m = /^(\d{4})[-/](\d{2})[-/](\d{2})/.exec(s);
    if (m) {
      const [, y, mo, d] = m;
      if (
        Number(mo) >= 1 &&
        Number(mo) <= 12 &&
        Number(d) >= 1 &&
        Number(d) <= 31
      ) {
        iso = `${y}-${mo}-${d}`;
      }
    }
  }
  if (!iso || iso < "1950-01-01") return null;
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

export const NOTA_SIN_DATO_REGISTRO =
  "sin dato de registro mercantil en la fuente abierta";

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

const RUES_ORG_NO_MERCANTIL =
  /SIN [AÁ]NIMO DE LUCRO|ENTIDAD.*P[UÚ]BLICA|CORPORACI[OÓ]N|FUNDACI[OÓ]N|ASOCIACI[OÓ]N|COOPERATIVA|COMUNIDADES IND[IÍ]GENAS/i;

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
 * Extrae todos los códigos CIIU de 4 dígitos registrados en cualquier columna
 * de actividad (`cod_ciiu_act_econ_pri`, `cod_ciiu_act_econ_sec`, `ciiu3`,
 * `ciiu4`) a través de todas las filas RUES del proveedor.
 */
export function extraerCiiusRues(
  filas: readonly RegistroRuesCrudo[],
): string[] {
  const vistos = new Set<string>();
  for (const fila of filas) {
    for (const campo of [
      fila.cod_ciiu_act_econ_pri,
      fila.cod_ciiu_act_econ_sec,
      fila.ciiu3,
      fila.ciiu4,
    ]) {
      if (!campo) continue;
      const m = /(\d{4})/.exec(String(campo).trim());
      if (m) vistos.add(m[1]);
    }
  }
  return [...vistos].sort();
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
  if (div >= 1 && div <= 3) return "A";
  if (div >= 5 && div <= 9) return "B";
  if (div >= 10 && div <= 33) return "C";
  if (div === 35) return "D";
  if (div >= 36 && div <= 39) return "E";
  if (div >= 41 && div <= 43) return "F";
  if (div >= 45 && div <= 47) return "G";
  if (div >= 49 && div <= 53) return "H";
  if (div >= 55 && div <= 56) return "I";
  if (div >= 58 && div <= 63) return "J";
  if (div >= 64 && div <= 66) return "K";
  if (div === 68) return "L";
  if (div >= 69 && div <= 75) return "M";
  if (div >= 77 && div <= 82) return "N";
  if (div === 84) return "O";
  if (div === 85) return "P";
  if (div >= 86 && div <= 88) return "Q";
  if (div >= 90 && div <= 93) return "R";
  if (div >= 94 && div <= 96) return "S";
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
  "15": ["B", "C", "D", "G", "H"],
  "22": ["C", "F", "G", "N"],
  "26": ["C", "D", "F", "G"],
  "27": ["C", "F", "G"],
  "30": ["B", "C", "F", "G"],
  "31": ["C", "F", "G"],
  "40": ["C", "D", "E", "F", "G"],
  "43": ["C", "G", "J", "M", "N"],
  "48": ["C", "G", "I"],
  "49": ["C", "G", "P", "R"],
  "50": ["A", "C", "G", "I"],
  "70": ["A", "E", "M", "N", "O", "S"],
  "72": ["C", "D", "E", "F", "L", "M", "N"],
  "76": ["E", "F", "N"],
  "78": ["G", "H", "N"],
  "80": ["J", "K", "L", "M", "N", "O", "P", "Q", "S"],
  "81": ["C", "D", "E", "F", "J", "M", "N", "P"],
  "82": ["J", "M", "N", "R", "S"],
  "83": ["D", "E", "F", "J", "O"],
  "84": ["K", "M", "O"],
  "90": ["G", "H", "I", "N", "R", "S"],
  "93": ["M", "N", "O", "P", "Q", "R", "S"],
  "94": ["O", "P", "Q", "R", "S"],
  "95": ["F", "L", "M", "O"],
};

export function extraerSegmentoUnspsc(
  unspsc: string | null | undefined,
): string | null {
  if (!unspsc) return null;
  const m = /(?:V\d+\.)?(\d{2})\d{4,}/.exec(unspsc.trim());
  return m ? m[1] : null;
}

export function evaluarActividadDistinta(
  ciius: string | readonly string[] | null,
  segmentosUnspsc: readonly string[],
): {
  distinta: boolean;
  seccionCiiu: string;
  seccionesCiiu: string[];
  ciiusEvaluados: string[];
  segmentosAjeno: string[];
} | null {
  const listaBruta = Array.isArray(ciius) ? ciius : ciius ? [ciius] : [];
  const ciiusEvaluados: string[] = [];
  const seccionesSet = new Set<string>();
  for (const codigo of listaBruta) {
    const limpio = String(codigo ?? "").trim();
    const sec = seccionCiiuDesdeCodigo(limpio);
    if (!sec) continue;
    const cod4 = /(\d{4})/.exec(limpio)?.[1] ?? limpio;
    if (!ciiusEvaluados.includes(cod4)) ciiusEvaluados.push(cod4);
    seccionesSet.add(sec);
  }
  const seccionesCiiu = [...seccionesSet].sort();
  if (seccionesCiiu.length === 0) return null;
  ciiusEvaluados.sort();

  const conocidos = [
    ...new Set(
      segmentosUnspsc.filter((s) => s in SECCIONES_CIIU_COMPATIBLES_POR_UNSPSC),
    ),
  ].sort();
  if (conocidos.length === 0) return null;

  const esCompatible = (seg: string) =>
    seccionesCiiu.some((sec) =>
      SECCIONES_CIIU_COMPATIBLES_POR_UNSPSC[seg].includes(sec),
    );

  const ajenos = conocidos.filter((seg) => !esCompatible(seg));
  if (ajenos.length === 0 || conocidos.some(esCompatible)) {
    return {
      distinta: false,
      seccionCiiu: seccionesCiiu[0],
      seccionesCiiu,
      ciiusEvaluados,
      segmentosAjeno: [],
    };
  }
  return {
    distinta: true,
    seccionCiiu: seccionesCiiu[0],
    seccionesCiiu,
    ciiusEvaluados,
    segmentosAjeno: ajenos,
  };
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

export function construirInstantanea(
  entrada: EntradaInstantanea,
): InstantaneaSismo {
  // Índice RUES: (a) por documento crudo para detectar PERSONA NATURAL antes de clasificar,
  // (b) por base9 canónica validada para los cruces de persona jurídica y evidencia societaria.
  const ruesPersonaNaturalCrudo = new Set<string>();
  const ruesSocietariaBase9 = new Set<string>();
  const ruesPorBase9 = new Map<string, RegistroRuesCrudo[]>();

  for (const r of entrada.registrosRues) {
    const org = String(r.organizacion_juridica ?? "").trim();
    const esPnRues = /PERSONA NATURAL/i.test(org);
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
    } else if (org.length > 0) {
      ruesSocietariaBase9.add(identidad.base9);
    }
    const lista = ruesPorBase9.get(identidad.base9) ?? [];
    lista.push(r);
    ruesPorBase9.set(identidad.base9, lista);
  }

  // Índice SECOP II proveedores antes de emitir contratos para resolver identidad
  // (p. ej. tipo_empresa = "Persona Natural colombiana" sin respaldo societario en RUES).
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

  // Orden estable por id_contrato antes de asignar IDs opacos pn-XXXX.
  const crudosOrdenados = [...entrada.contratosCrudos].sort((a, b) =>
    String(a.id_contrato).localeCompare(String(b.id_contrato)),
  );

  let secuenciaPn = 0;
  let resueltosPorEntidad = 0;
  let noNitNoCc = 0;
  let nitPersonaNatural = 0;

  const contratos: ContratoInstantanea[] = [];
  const codigosProveedorPorBase9 = new Map<string, Set<string>>();
  const segmentosUnspscPorBase9 = new Map<string, Set<string>>();
  const nitPublicadoPorBase9 = new Map<string, string>();

  for (const r of crudosOrdenados) {
    const id = String(r.id_contrato).trim();
    const firmadoEn = String(r.fecha_de_firma ?? "").slice(0, 10);
    const tipoDoc = String(r.tipodocproveedor ?? "").trim();
    const docCrudo = String(r.documento_proveedor ?? "").trim();
    const codProv = String(r.codigo_proveedor ?? "").trim();

    const identidad =
      tipoDoc === "NIT" ? canonicalizarNitJuridico(docCrudo) : null;
    const ruesMarcaNatural =
      ruesPersonaNaturalCrudo.has(docCrudo) ||
      (identidad !== null && ruesPersonaNaturalCrudo.has(identidad.base9));
    const secopMarcaNaturalSinRespaldo =
      identidad !== null &&
      !ruesSocietariaBase9.has(identidad.base9) &&
      filasSecopVerificadas(identidad.base9, codProv ? [codProv] : []).some(
        (f) =>
          normalizarClaveTexto(String(f.tipo_empresa ?? "")) ===
          "PERSONA NATURAL COLOMBIANA",
      );
    const esNitJuridico =
      tipoDoc === "NIT" &&
      identidad !== null &&
      !ruesMarcaNatural &&
      !secopMarcaNaturalSinRespaldo;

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
    if (esNitJuridico && identidad) {
      const nitCanonico = nitPublicadoPorBase9.get(identidad.base9) ?? docCrudo;
      nitPublicadoPorBase9.set(identidad.base9, nitCanonico);
      const nombre = String(r.proveedor_adjudicado ?? "").trim() || null;
      proveedor = { tipo: "juridica", id: nitCanonico, nombre };
      if (codProv) {
        const set = codigosProveedorPorBase9.get(identidad.base9) ?? new Set();
        set.add(codProv);
        codigosProveedorPorBase9.set(identidad.base9, set);
      }
      const seg = extraerSegmentoUnspsc(r.codigo_de_categoria_principal);
      if (seg) {
        const set = segmentosUnspscPorBase9.get(identidad.base9) ?? new Set();
        set.add(seg);
        segmentosUnspscPorBase9.set(identidad.base9, set);
      }
    } else {
      secuenciaPn += 1;
      proveedor = {
        tipo: "natural",
        id: `pn-${String(secuenciaPn).padStart(4, "0")}`,
        nombre: null,
      };
    }

    const objeto = normalizarObjeto(r.objeto_del_contrato, !esNitJuridico);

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
    if (c.proveedor.tipo !== "juridica") continue;
    const idProv = canonicalizarNitJuridico(c.proveedor.id);
    if (!idProv) continue;
    const prev = provAcum.get(idProv.base9);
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
      provAcum.set(idProv.base9, {
        base9: idProv.base9,
        nit: c.proveedor.id,
        nombre: c.proveedor.nombre ?? c.proveedor.id,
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
      const fechasRues = filasRues
        .map((f) => fechaRuesAIso(f.fecha_matricula))
        .filter((f): f is string => f !== null)
        .sort();
      const ruesMatriculadoEn = fechasRues[0] ?? null;

      // Fecha de actualización más reciente en las filas RUES del proveedor (o extracción)
      const fechasActRues = filasRues
        .map((f) => fechaRuesAIso(f.fecha_actualizacion))
        .filter((f): f is string => f !== null)
        .sort();
      const fechaFuenteRues = fechasActRues.at(-1) ?? fechaExtraccion;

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
          fuente: "SECOP II · Proveedores Registrados",
          fechaFuente: fechaExtraccion,
        });
      }

      if (filasRues.length === 0) {
        if (obligacion === "si") {
          senales.push({
            codigo: "SIN_REGISTRO_ABIERTO",
            detalle:
              "NIT de sociedad mercantil no encontrado en el registro mercantil abierto de Confecámaras; esto no constituye prueba de irregularidad.",
            fuente: "RUES abierto · Confecámaras",
            fechaFuente: fechaExtraccion,
          });
        } else if (obligacion === "indeterminado") {
          notaRegistro = NOTA_SIN_DATO_REGISTRO;
        }
      } else {
        if (ultimoAnoRenovado !== null) {
          notaRegistro = `Última renovación visible en el registro abierto: ${ultimoAnoRenovado} (actualizado ${fechaFuenteRues}).`;
        }

        if (
          ruesMatriculadoEn &&
          p.primeraFirma &&
          esMenosDe12MesesAntes(ruesMatriculadoEn, p.primeraFirma)
        ) {
          senales.push({
            codigo: "EMPRESA_RECIENTE",
            detalle: `Matrícula en RUES abierto del ${ruesMatriculadoEn}, menos de 12 meses antes de su primer contrato en el conjunto (${p.primeraFirma}).`,
            fuente: "RUES abierto · Confecámaras",
            fechaFuente: fechaFuenteRues,
          });
        }

        const ciiusRegistrados = extraerCiiusRues(filasRues);
        const segs = [...(segmentosUnspscPorBase9.get(p.base9) ?? [])];
        const evalAct = evaluarActividadDistinta(ciiusRegistrados, segs);
        if (evalAct?.distinta) {
          senales.push({
            codigo: "ACTIVIDAD_DISTINTA",
            detalle: `Actividades CIIU registradas en RUES (${evalAct.ciiusEvaluados.join(", ")}; secciones ${evalAct.seccionesCiiu.join(", ")}) sin correspondencia con el segmento UNSPSC contratado (${evalAct.segmentosAjeno.join(", ")}).`,
            fuente: "RUES abierto · Confecámaras",
            fechaFuente: fechaFuenteRues,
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
        senales.push({
          codigo: "SANCION_PREVIA",
          detalle: `Registra ${sancionesUnicas.size} sanción(es) en el registro de Multas y Sanciones de SECOP I.`,
          fuente: "Multas y Sanciones SECOP I",
          fechaFuente: fechasSancion.at(-1) ?? fechaExtraccion,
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

  for (const c of contratos) {
    totalValor += BigInt(c.valorCop);
    totalPagado += BigInt(c.pagadoCop);
    totalFacturado += BigInt(c.facturadoCop);
    entidadesUnicas.add(c.entidad.nombre);
    const idEnt = canonicalizarNitJuridico(c.entidad.nit);
    if (idEnt) nitsEntidadUnicos.add(idEnt.base9);
    if (c.proveedor.tipo === "natural") contratosPersonaNatural += 1;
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
  if (nitPersonaNatural > 0) {
    advertencias.push(
      `${nitPersonaNatural} contratos registrados en SECOP II con tipo NIT corresponden a persona natural comerciante (identificación no societaria o clasificación de persona natural en el registro mercantil) y se anonimizaron como persona natural (Ley 1581 de 2012).`,
    );
  }
  if (noNitNoCc > 0) {
    advertencias.push(
      `${noNitNoCc} contratos con tipo de documento del proveedor distinto de NIT y de cédula de ciudadanía se anonimizaron como persona natural (Ley 1581 de 2012).`,
    );
  }
  if (contratosPersonaNatural > 0) {
    advertencias.push(
      `La descripción del objeto se omite por defecto en todos los ${contratosPersonaNatural} contratos de persona natural (Ley 1581 de 2012).`,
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
