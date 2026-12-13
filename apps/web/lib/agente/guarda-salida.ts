/**
 * Guarda de salida en el servidor, ejecutada antes de llamar a Kapso.
 *
 * Normaliza primero con NFKC, elimina caracteres invisibles/de ancho cero
 * (`\u200B-\u200F`, `\u2060-\u2064`, `\uFEFF`, `\u00AD`) y translitera dígitos
 * arábigo-índicos (`٠-٩`, `۰-۹`) a ASCII antes de toda regla.
 *
 * Bloquea cualquier borrador conversacional que contenga:
 * 1. Números de documento (NIT etiquetado o sin etiqueta como `900 123 456 7`,
 *    cédula) o teléfonos crudos (`+57 300 123 45 67`, ancho completo, etc.).
 * 2. Secretos, tokens o asignaciones de credenciales (`Clave: ...`, `sk-...`,
 *    `ghp_...`, `xox...`, cadenas tipo llave >= 24 caracteres).
 * 3. Códigos internos de rubro (`AGU-01`, `agu-01`, `AGU_01`, `AGU 01`) para
 *    sesiones públicas (los roles de funcionario sí pueden ver códigos de rubro).
 * 4. Palabras o formas verbales acusatorias (`estafó`, `sospechoso`, `mafia`,
 *    `corrupto`, etc.) y referencias a «demo» / «demostración».
 * 5. Enlaces o dominios con cualquier TLD (`evil.site/x`) fuera de los 7 tipos
 *    cerrados sobre la URL base del producto.
 * 6. Cualquier cifra numérica (de cualquier tamaño, incluidos `87 %` o `347` y
 *    montos monetarios) cuyo valor no aparezca en los campos numéricos reales de
 *    los resultados de herramientas de este turno (sin respaldo falso por fechas).
 *
 * La nota de corrección (`notaCorreccion`) nunca incrusta el texto bloqueado;
 * solo indica el tipo de contenido detenido.
 */
import { ROLES_OFICIALES } from "./catalogo";
import { type EnlaceAgente, TIPOS_ENLACE_AGENTE, urlDeEnlace } from "./enlaces";

export type CodigoViolacionGuarda =
  | "NUMERO_DOCUMENTO"
  | "SECRETO_O_CREDENCIAL"
  | "CODIGO_RUBRO_INTERNO"
  | "PALABRA_ACUSATORIA"
  | "PALABRA_DEMO"
  | "ENLACE_NO_AUTORIZADO"
  | "NUMERO_NO_RESPALDADO";

export interface ViolacionGuarda {
  codigo: CodigoViolacionGuarda;
  detalle: string;
}

export interface ResultadoGuardaSalida {
  ok: boolean;
  violaciones: ViolacionGuarda[];
  enlacesValidados: EnlaceAgente[];
  notaCorreccion: string | null;
}

/** Límite legible por mensaje de WhatsApp al dividir respuestas largas. */
export const LIMITE_PARTE_WHATSAPP = 1500;

const PATRON_INVISIBLES =
  /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/g;

const ETIQUETA_TIPO_VIOLACION: Readonly<Record<CodigoViolacionGuarda, string>> =
  {
    NUMERO_DOCUMENTO: "número de documento o teléfono",
    SECRETO_O_CREDENCIAL: "credencial o cadena tipo token",
    CODIGO_RUBRO_INTERNO: "código interno de rubro",
    PALABRA_ACUSATORIA: "término acusatorio o especulativo",
    PALABRA_DEMO: "referencia a demo o demostración",
    ENLACE_NO_AUTORIZADO: "enlace o dominio fuera de los tipos cerrados",
    NUMERO_NO_RESPALDADO:
      "cifra sin respaldo en los valores de las herramientas",
  };

const ROLES_OFICIALES_SET = new Set<string>(ROLES_OFICIALES);

const PATRONES_DOCUMENTO: readonly RegExp[] = [
  // NIT con dígito de verificación: 901234567-8, 901.234.567-8 o 900 123 456 7
  /\b\d{3}[\s.]\d{3}[\s.]\d{3}[\s.-]\d\b/g,
  /\b\d{8,10}-\d\b/g,
  // Etiqueta explícita NIT / cédula / C.C. / documento seguida de dígitos
  /\b(?:nit|c\.?\s*c\.?|c[eé]dula|documento|identificaci[oó]n)\s*(?:n[°º.]?|#|:)?\s*\d[\d.\-\s]{5,14}\d\b/gi,
  // Teléfono colombiano crudo en cualquier agrupación (+57 300 123 45 67, 300 123 4567, 573001234567)
  /(?:(?:\+\s*57[\s.-]?|\b57[\s.-]?|\b)3\d{2}(?:[\s.-]?\d){7}\b)/g,
];

const PATRONES_SECRETO: readonly RegExp[] = [
  /\b(?:sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|gho_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,}|xox[baprs]-[A-Za-z0-9-]{8,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{10,}\b/gi,
  /\b(?:clave|contrase[nñ]a|password|passwd|token|api[\s_-]*key|secret[oa]?|llave[\s_-]*secreta|credencial(?:es)?)\s*[:=]\s*\S+/gi,
  /\b(?=[A-Za-z0-9_-]*[A-Za-z])(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{24,}\b/g,
  /\b[A-Za-z0-9+/=_-]{28,}\b/g,
];

// Códigos internos de rubro en variantes de caja y separador (`AGU-01`, `agu-01`, `AGU_01`, `AGU 01`)
const PATRONES_CODIGO_RUBRO: readonly RegExp[] = [
  // Con guion o guion bajo en cualquier caja (ej. AGU-01, agu-01, AGU_01, alim_02)
  /(?<![A-Za-z0-9.])\b[a-zA-Z]{2,5}[-_]\d{2,3}\b/g,
  // En mayúsculas con espacio (ej. AGU 01, SAL 02, ALIM 01)
  /(?<![A-Za-z0-9.])\b[A-Z]{2,5}\s+\d{2,3}\b/g,
  // Prefijos de rubro conocidos en cualquier caja con espacio (ej. agu 01, sal 02)
  /(?<![A-Za-z0-9.])\b(?:agu|sal|edu|ali|alim|viv|via|vias|inf|infr|ene|ener|alb|albe|res|rese|san|sane|log|logi|seg|segu|com|comu|tec|tecn|hum|huma|med|medi|obr|obra|equ|equi|eme|emer|rec|recu|rub|rubr)\s+\d{2,3}\b/gi,
];

// Palabras y formas verbales acusatorias / especulativas (sobre texto normalizado sin tildes)
const PALABRAS_ACUSATORIAS: readonly RegExp[] = [
  /\bcorrupt[oa]s?\b/g,
  /\bcorrupcion\b/g,
  /\bladron(?:es|a|as)?\b/g,
  /\brob(?:o|aron|ando|an|ar|ado|ados)\b/g,
  /\bestaf(?:a|as|o|aron|ando|ar|ado|ados|ador(?:es|a|as)?)\b/g,
  /\bfraud(?:e|es|ulent[oa]s?)\b/g,
  /\bdelit(?:o|os)\b/g,
  /\bdelincuent(?:e|es)\b/g,
  /\bcriminal(?:es)?\b/g,
  /\bdesfalc(?:o|os|aron|ar|ado)\b/g,
  /\bsoborn(?:o|os|aron|ar|ado)\b/g,
  /\bcoima(?:s)?\b/g,
  /\bpeculado\b/g,
  /\bcohecho\b/g,
  /\btestaferr(?:o|os|a|as)\b/g,
  /\blavado de activos\b/g,
  /\bcartelizacion\b/g,
  /\bmalversacion\b/g,
  /\bcolusion\b/g,
  /\bsospech(?:os[oa]s?|a|as|ar|ando)\b/g,
  /\bmafi(?:a|as|os[oa]s?)\b/g,
  /\bculpabl(?:e|es)\b/g,
  /\bilegal(?:es|mente)?\b/g,
  /\bilicit[oa]s?\b/g,
];

const PATRON_DEMO = /\bdemo(?:s|stracion(?:es)?|strativ[oa]s?)?\b/g;

const PATRON_MARKDOWN_LINK = /\[([^\]]*)\]\(([^)\s]+)\)/g;
const PATRON_URL_EXPLICITA =
  /(?:https?:\/\/|ftp:\/\/|mailto:|www\.)[^\s<>()[\]"'`]+/gi;
// Cualquier dominio desnudo con cualquier TLD de 2 a 24 letras (ej. evil.site/x, phish.xyz)
const PATRON_DOMINIO_CUALQUIER_TLD =
  /(?<![@/\w.-])\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.[a-z]{2,24}(?:\/[^\s<>()[\]"'`]*)?\b/gi;

const PATRON_FECHA_ISO = /\b\d{4}-\d{2}-\d{2}\b/g;

/**
 * Normaliza NFKC, elimina caracteres invisibles/de ancho cero y convierte
 * dígitos arábigo-índicos (`٠-٩`, `۰-۹`) a dígitos ASCII `0-9`.
 */
export function normalizarTextoGuarda(texto: string): string {
  return texto
    .normalize("NFKC")
    .replace(PATRON_INVISIBLES, "")
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x06f0));
}

function normalizarSinTildes(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function limpiarPuntuacionFinalUrl(url: string): string {
  return url.replace(/[.,;:!?)'"»]+$/g, "");
}

/**
 * Construye el mapa exacto `url -> EnlaceAgente` de todos los enlaces cerrados
 * válidos para esta base y conjunto de claves públicas de rubro.
 */
export function construirMapaEnlacesCerrados(
  urlBase: string,
  clavesRubroValidas: ReadonlySet<string>,
): Map<string, EnlaceAgente> {
  const mapa = new Map<string, EnlaceAgente>();
  for (const kind of TIPOS_ENLACE_AGENTE) {
    if (kind === "vista_rubro") {
      for (const key of clavesRubroValidas) {
        const par: EnlaceAgente = { kind: "vista_rubro", key };
        mapa.set(urlDeEnlace(urlBase, par), par);
      }
    } else {
      const par: EnlaceAgente = { kind, key: null };
      mapa.set(urlDeEnlace(urlBase, par), par);
    }
  }
  return mapa;
}

export interface EvidenciaHerramientas {
  /** Valores numéricos normalizados provenientes estrictamente de campos numéricos reales (no de fechas ni texto). */
  valoresNumericos: Set<string>;
  /** Fechas ISO exactas (YYYY-MM-DD) devueltas por las herramientas. */
  fechasExactas: Set<string>;
  /** Identificadores de contrato exactos (ej. CO1.PCCNTR.9826578) devueltos por las herramientas. */
  identificadoresExactos: Set<string>;
}

function registrarValorNumerico(
  set: Set<string>,
  crudo: string,
  clave?: string,
): void {
  const limpio = crudo.trim().replace(/^(-?)/, "");
  if (!limpio) return;
  const soloDigitos = limpio.replace(/[.,]/g, "");
  if (!/^\d+$/.test(soloDigitos)) return;

  set.add(soloDigitos);
  const sinCeros = soloDigitos.replace(/^0+/, "") || "0";
  set.add(sinCeros);

  const decimalNorm = limpio.replace(",", ".");
  if (/^\d+\.\d+$/.test(decimalNorm)) {
    const f = Number(decimalNorm);
    if (Number.isFinite(f)) {
      set.add(decimalNorm);
      set.add(f.toFixed(1));
      set.add(f.toFixed(2));
      set.add(String(Math.round(f)));
    }
  }

  // Campos en puntos básicos (`topeBps`: 3000 → 30 % / 30.0 %)
  if (clave && /bps$/i.test(clave)) {
    const n = Number(sinCeros);
    if (Number.isFinite(n)) {
      const pct = n / 100;
      set.add(String(pct));
      set.add(pct.toFixed(1));
      set.add(String(Math.round(pct)));
    }
  }

  // Montos grandes en COP: permite equivalentes redondeados en miles, millones o mil millones
  if (sinCeros.length >= 6 && /^\d+$/.test(sinCeros)) {
    const n = Number(sinCeros);
    if (Number.isFinite(n)) {
      for (const divisor of [1_000, 1_000_000, 1_000_000_000]) {
        if (n >= divisor) {
          const q = n / divisor;
          set.add(String(Math.round(q)));
          set.add(String(Math.floor(q)));
          set.add(q.toFixed(1));
          set.add(q.toFixed(2));
          set.add(q.toFixed(1).replace(".", ""));
          set.add(q.toFixed(2).replace(".", ""));
        }
      }
    }
  }
}

/**
 * Recorre estructuralmente los resultados de herramientas del turno y extrae
 * únicamente valores numéricos reales (montos, conteos, porcentajes) separados
 * de fechas ISO e identificadores de contrato, evitando respaldos falsos por
 * subcadenas de fechas o prosa.
 */
export function extraerEvidenciaDeHerramientas(
  resultadosHerramientas: readonly unknown[],
): EvidenciaHerramientas {
  const valoresNumericos = new Set<string>();
  const fechasExactas = new Set<string>();
  const identificadoresExactos = new Set<string>();

  const visitar = (valor: unknown, clave?: string): void => {
    if (valor === null || valor === undefined) return;
    if (typeof valor === "number" && Number.isFinite(valor)) {
      registrarValorNumerico(valoresNumericos, String(valor), clave);
      return;
    }
    if (typeof valor === "bigint") {
      registrarValorNumerico(valoresNumericos, valor.toString(), clave);
      return;
    }
    if (typeof valor === "string") {
      const norm = normalizarTextoGuarda(valor).trim();
      if (!norm) return;
      // Fecha ISO exacta (YYYY-MM-DD o ISO completo): respalda solo la fecha completa, jamás "21" o "08" aislados
      const mFecha = /^(\d{4}-\d{2}-\d{2})(?:[T\s].*)?$/.exec(norm);
      if (mFecha) {
        fechasExactas.add(mFecha[1]);
        return;
      }
      // Número puro (ej. valorCop: "1079131571", facturadoCop: "965857089", pagadoCop: "0", ipm: "24.5")
      if (/^-?\d+(?:[.,]\d+)?$/.test(norm)) {
        registrarValorNumerico(valoresNumericos, norm, clave);
        return;
      }
      // Identificador de contrato SECOP u otro ID alfanumérico con dígitos (ej. CO1.PCCNTR.9826578)
      if (
        (clave === "id" || clave === "contrato") &&
        /^[A-Za-z0-9._-]{4,60}$/.test(norm)
      ) {
        identificadoresExactos.add(norm);
      }
      return;
    }
    if (Array.isArray(valor)) {
      for (const item of valor) visitar(item, clave);
      return;
    }
    if (typeof valor === "object") {
      for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
        visitar(v, k);
      }
    }
  };

  for (const res of resultadosHerramientas) {
    visitar(res);
  }

  return { valoresNumericos, fechasExactas, identificadoresExactos };
}

/** Alias de compatibilidad que expone los valores numéricos normalizados del turno. */
export function extraerNumerosDeHerramientas(
  resultadosHerramientas: readonly unknown[],
): Set<string> {
  return extraerEvidenciaDeHerramientas(resultadosHerramientas)
    .valoresNumericos;
}

function numeroEstaRespaldado(
  expresion: string,
  numerosPermitidos: ReadonlySet<string>,
): boolean {
  const limpio = expresion.trim().toLowerCase();
  const numMatch = /\d(?:[\d.,\s]*\d)?/.exec(limpio);
  if (!numMatch) return true;
  const crudo = numMatch[0].replace(/\s+/g, "").replace(/[.,]+$/, "");
  const soloDigitos = crudo.replace(/[.,]/g, "");
  const sinCeros = soloDigitos.replace(/^0+/, "") || "0";

  if (numerosPermitidos.has(soloDigitos) || numerosPermitidos.has(sinCeros)) {
    return true;
  }

  // Formato decimal colombiano o inglés (`12,5` o `12.5`)
  const decimalNorm = crudo.replace(",", ".");
  if (/^\d+\.\d{1,2}$/.test(decimalNorm)) {
    const f = Number(decimalNorm);
    if (
      numerosPermitidos.has(decimalNorm) ||
      numerosPermitidos.has(f.toFixed(1)) ||
      numerosPermitidos.has(f.toFixed(2)) ||
      numerosPermitidos.has(String(Math.round(f)))
    ) {
      return true;
    }
  }

  // Expresión con escala explícita (`$300 millones`, `1,5 mil millones`, `200 mil COP`)
  if (/(?:mil\s+millones|millones|mill[oó]n|mil\b)/i.test(limpio)) {
    const escala = /mil\s+millones/i.test(limpio)
      ? 1_000_000_000
      : /millon/i.test(limpio)
        ? 1_000_000
        : 1_000;
    const baseNum = Number(
      crudo.replace(/\.(?=\d{3}\b)/g, "").replace(",", "."),
    );
    if (Number.isFinite(baseNum)) {
      const expandido = String(Math.round(baseNum * escala));
      if (numerosPermitidos.has(expandido)) return true;
    }
  }

  return false;
}

export function evaluarGuardaSalida(params: {
  texto: string;
  resultadosHerramientas: readonly unknown[];
  urlBase: string;
  clavesRubroValidas?: ReadonlySet<string>;
  /** Rol de la sesión desde PostgreSQL (`publico` por defecto, fail-closed). */
  rol?: string;
}): ResultadoGuardaSalida {
  const violaciones: ViolacionGuarda[] = [];
  const enlacesValidados: EnlaceAgente[] = [];
  const clavesRubroValidas = params.clavesRubroValidas ?? new Set<string>();
  const mapaEnlaces = construirMapaEnlacesCerrados(
    params.urlBase,
    clavesRubroValidas,
  );
  const esFuncionario =
    typeof params.rol === "string" && ROLES_OFICIALES_SET.has(params.rol);

  // 0. Normalización NFKC + eliminación de caracteres de ancho cero + dígitos arábigo-índicos → ASCII
  const textoNormalizado = normalizarTextoGuarda(params.texto);
  const evidencia = extraerEvidenciaDeHerramientas(
    params.resultadosHerramientas,
  );

  // 5. Enlaces (solo URLs exactas de los 7 tipos cerrados sobre `urlBase`)
  let textoSinEnlacesValidos = textoNormalizado;
  for (const _m of textoNormalizado.matchAll(PATRON_MARKDOWN_LINK)) {
    violaciones.push({
      codigo: "ENLACE_NO_AUTORIZADO",
      detalle: "Enlace en formato Markdown no permitido.",
    });
    break;
  }

  const urlsEncontradas = new Set<string>();
  for (const m of textoNormalizado.matchAll(PATRON_URL_EXPLICITA)) {
    const limpia = limpiarPuntuacionFinalUrl(m[0]);
    if (limpia) urlsEncontradas.add(limpia);
  }

  for (const url of urlsEncontradas) {
    const par = mapaEnlaces.get(url);
    if (par) {
      if (
        !enlacesValidados.some((e) => e.kind === par.kind && e.key === par.key)
      ) {
        enlacesValidados.push(par);
      }
      textoSinEnlacesValidos = textoSinEnlacesValidos.split(url).join(" ");
    } else {
      violaciones.push({
        codigo: "ENLACE_NO_AUTORIZADO",
        detalle: "URL fuera de los tipos cerrados del producto.",
      });
    }
  }

  // Retirar identificadores de contrato SECOP exactos devueltos por herramientas (ej. CO1.PCCNTR.9826578)
  // para que no disparen falsos positivos de dominio desnudo ni de cifras sueltas
  let textoSinIdsNiEnlaces = textoSinEnlacesValidos;
  for (const idExacto of evidencia.identificadoresExactos) {
    textoSinIdsNiEnlaces = textoSinIdsNiEnlaces.split(idExacto).join(" ");
  }

  // Dominios desnudos con cualquier TLD (ej. evil.site/x, phish.xyz)
  PATRON_DOMINIO_CUALQUIER_TLD.lastIndex = 0;
  for (const m of textoSinIdsNiEnlaces.matchAll(PATRON_DOMINIO_CUALQUIER_TLD)) {
    const candidato = m[0];
    // Excluir abreviaturas todas en mayúsculas sin barra ni ruta (ej. S.A.S.)
    if (!candidato.includes("/") && candidato === candidato.toUpperCase()) {
      continue;
    }
    violaciones.push({
      codigo: "ENLACE_NO_AUTORIZADO",
      detalle: "Dominio o ruta web fuera de los tipos cerrados.",
    });
    break;
  }

  // 1. Números de documento (NIT, cédula, `900 123 456 7`) y teléfonos crudos (`+57 300 123 45 67`)
  for (const patron of PATRONES_DOCUMENTO) {
    patron.lastIndex = 0;
    if (patron.test(textoSinIdsNiEnlaces)) {
      violaciones.push({
        codigo: "NUMERO_DOCUMENTO",
        detalle: "Posible número de documento o teléfono detectado.",
      });
      break;
    }
  }

  // 2. Secretos, tokens y asignaciones de credenciales
  for (const patron of PATRONES_SECRETO) {
    patron.lastIndex = 0;
    if (patron.test(textoSinIdsNiEnlaces)) {
      violaciones.push({
        codigo: "SECRETO_O_CREDENCIAL",
        detalle: "Posible credencial o cadena tipo token detectada.",
      });
      break;
    }
  }

  // 3. Códigos internos de rubro (bloqueados para público; permitidos para funcionarios)
  if (!esFuncionario) {
    for (const patron of PATRONES_CODIGO_RUBRO) {
      patron.lastIndex = 0;
      if (patron.test(textoSinIdsNiEnlaces)) {
        violaciones.push({
          codigo: "CODIGO_RUBRO_INTERNO",
          detalle: "Código interno de rubro no permitido en alcance público.",
        });
        break;
      }
    }
  }

  // 4. Palabras / formas verbales acusatorias y palabra "demo" / variantes
  const sinTildes = normalizarSinTildes(textoSinIdsNiEnlaces);
  for (const patron of PALABRAS_ACUSATORIAS) {
    patron.lastIndex = 0;
    if (patron.test(sinTildes)) {
      violaciones.push({
        codigo: "PALABRA_ACUSATORIA",
        detalle: "Término acusatorio o especulativo no permitido.",
      });
      break;
    }
  }

  PATRON_DEMO.lastIndex = 0;
  if (PATRON_DEMO.test(sinTildes)) {
    violaciones.push({
      codigo: "PALABRA_DEMO",
      detalle: "Referencia a demo o demostración no permitida.",
    });
  }

  // 6. Cifras de CUALQUIER tamaño (1+ dígitos, porcentajes y montos) con procedencia estricta de valores
  // Retira primero fechas ISO exactas respaldadas por las herramientas del turno (ej. 2026-08-21)
  let textoParaNumeros = textoSinIdsNiEnlaces;
  for (const mFecha of textoSinIdsNiEnlaces.matchAll(PATRON_FECHA_ISO)) {
    if (evidencia.fechasExactas.has(mFecha[0])) {
      textoParaNumeros = textoParaNumeros.split(mFecha[0]).join(" ");
    }
  }
  // Para funcionarios, los códigos de rubro permitidos (ej. AGU-01) no deben fallar como cifra suelta "01"
  if (esFuncionario) {
    for (const patron of PATRONES_CODIGO_RUBRO) {
      patron.lastIndex = 0;
      textoParaNumeros = textoParaNumeros.replace(patron, " ");
    }
  }

  const citasNumericas = new Set<string>();
  const patronDineroOPorcentaje =
    /(?:\$\s*\d[\d.,]*(?:\s*(?:mil\s+millones|millones|mill[oó]n|mil))?|\b\d[\d.,]*\s*(?:%|por\s+ciento|COP|pesos|mil\s+millones|millones|mill[oó]n)\b)/gi;
  for (const m of textoParaNumeros.matchAll(patronDineroOPorcentaje)) {
    citasNumericas.add(m[0].trim());
  }

  // Cualquier cifra numérica de cualquier tamaño (1 o más dígitos)
  const patronCualquierNumero = /\b\d(?:[\d.,]*\d)?\b/g;
  for (const m of textoParaNumeros.matchAll(patronCualquierNumero)) {
    citasNumericas.add(m[0].trim());
  }

  for (const cita of citasNumericas) {
    if (!numeroEstaRespaldado(cita, evidencia.valoresNumericos)) {
      violaciones.push({
        codigo: "NUMERO_NO_RESPALDADO",
        detalle:
          "Cifra sin respaldo en los valores numéricos de las herramientas de este turno.",
      });
      break;
    }
  }

  if (violaciones.length === 0) {
    return {
      ok: true,
      violaciones: [],
      enlacesValidados,
      notaCorreccion: null,
    };
  }

  // La nota de corrección NUNCA incrusta la cadena bloqueada: solo nombra los tipos de contenido detenidos.
  const tiposUnicos = [
    ...new Set(violaciones.map((v) => ETIQUETA_TIPO_VIOLACION[v.codigo])),
  ];
  return {
    ok: false,
    violaciones,
    enlacesValidados: [],
    notaCorreccion:
      `Su borrador fue detenido por la guarda de salida por contener: ${tiposUnicos.join(", ")}. ` +
      "Reescriba la respuesta en español de Colombia tratando de usted, omitiendo ese tipo de contenido " +
      "y utilizando únicamente valores numéricos y enlaces devueltos por las herramientas de este turno.",
  };
}

/**
 * Divide un texto largo respetando el límite legible de WhatsApp sin cortar
 * URLs ni palabras a la mitad.
 */
export function partirMensajeWhatsApp(
  texto: string,
  maxLargo = LIMITE_PARTE_WHATSAPP,
): string[] {
  const limpio = texto.trim();
  if (!limpio) return [];
  if (limpio.length <= maxLargo) return [limpio];

  const partes: string[] = [];
  let restante = limpio;

  while (restante.length > maxLargo) {
    const ventana = restante.slice(0, maxLargo);
    let corte = ventana.lastIndexOf("\n\n");
    if (corte < Math.floor(maxLargo * 0.4)) {
      corte = ventana.lastIndexOf("\n");
    }
    if (corte < Math.floor(maxLargo * 0.4)) {
      corte = ventana.lastIndexOf(" ");
    }
    if (corte <= 0) {
      corte = maxLargo;
    }
    partes.push(restante.slice(0, corte).trim());
    restante = restante.slice(corte).trim();
  }

  if (restante) {
    partes.push(restante);
  }
  return partes;
}
