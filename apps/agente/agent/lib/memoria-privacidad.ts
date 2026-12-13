/**
 * Validador de privacidad para memoria durable (`fileMemory`) y saneamiento de
 * texto entrante antes de entrar a la sesión persistida de `eve`.
 *
 * Aplica normalización NFKC + remoción de caracteres de ancho cero y bloquea:
 * - Teléfonos (incluidos dígitos Unicode de ancho completo)
 * - Números de documento (NIT, cédula, identificación)
 * - Credenciales y cadenas tipo token (`sk-...`, `ghp_...`, `xox...`, 24+ chars, `clave: ...`)
 * - Códigos internos de rubro (`AGU-01`, `SAL-02`)
 */

const PATRON_INVISIBLES = /[\u200B-\u200D\uFEFF\u00AD]/g;

const PATRONES_TELEFONO: readonly RegExp[] = [
  /\b(?:\+?57[\s.-]?)?3\d{2}[\s.-]?\d{3}[\s.-]?\d{4}\b/g,
  /\+\d{1,3}[\s.-]?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b/g,
];

const PATRONES_DOCUMENTO: readonly RegExp[] = [
  /\b\d{3}\.\d{3}\.\d{3}-\d\b/g,
  /\b\d{8,10}-\d\b/g,
  /\b(?:nit|c\.?\s*c\.?|c[eé]dula|documento|identificaci[oó]n)\s*(?:n[°º.]?|#|:)?\s*\d[\d.\-\s]{5,14}\d\b/gi,
  /\b\d{8,12}\b/g,
];

const PATRONES_TOKEN: readonly RegExp[] = [
  /\b(?:sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|gho_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,}|xox[baprs]-[A-Za-z0-9-]{8,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{10,}\b/gi,
  /\b(?:clave|contrase[nñ]a|password|passwd|token|api[\s_-]*key|secret[oa]?|llave[\s_-]*secreta|credencial(?:es)?)\s*[:=]\s*\S+/gi,
  /\b(?=[A-Za-z0-9_-]*[A-Za-z])(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{24,}\b/g,
  /\b[A-Za-z0-9+/=_-]{28,}\b/g,
];

const PATRON_CODIGO_RUBRO = /(?<![A-Za-z0-9.])\b[A-Z]{2,5}-\d{2,3}\b/g;

export type MotivoRechazoMemoria =
  | "TELEFONO"
  | "NUMERO_DOCUMENTO"
  | "TOKEN_O_CREDENCIAL"
  | "CODIGO_RUBRO_INTERNO";

export interface ResultadoValidacionMemoria {
  ok: boolean;
  motivos: MotivoRechazoMemoria[];
}

function normalizarNfkc(texto: string): string {
  return texto.normalize("NFKC").replace(PATRON_INVISIBLES, "");
}

function coincideAlguno(texto: string, patrones: readonly RegExp[]): boolean {
  for (const p of patrones) {
    p.lastIndex = 0;
    if (p.test(texto)) return true;
  }
  return false;
}

/**
 * Valida una entrada antes de guardarla en `fileMemory()`. Rechaza teléfonos,
 * números de documento (NIT/cédula), cadenas tipo token/credencial y códigos
 * internos de rubro.
 */
export function validarEntradaMemoria(
  texto: string,
): ResultadoValidacionMemoria {
  const norm = normalizarNfkc(texto);
  const motivos: MotivoRechazoMemoria[] = [];

  if (coincideAlguno(norm, PATRONES_TELEFONO)) {
    motivos.push("TELEFONO");
  }
  if (coincideAlguno(norm, PATRONES_DOCUMENTO)) {
    motivos.push("NUMERO_DOCUMENTO");
  }
  if (coincideAlguno(norm, PATRONES_TOKEN)) {
    motivos.push("TOKEN_O_CREDENCIAL");
  }
  PATRON_CODIGO_RUBRO.lastIndex = 0;
  if (PATRON_CODIGO_RUBRO.test(norm)) {
    motivos.push("CODIGO_RUBRO_INTERNO");
  }

  return { ok: motivos.length === 0, motivos };
}

/**
 * Redacta teléfonos, números de documento y cadenas tipo token en el texto
 * entrante de WhatsApp antes de ingresarlo a la sesión durable de `eve`,
 * conservando intacto el resto de la consulta ciudadana.
 */
export function sanearTextoEntranteParaSesion(texto: string): string {
  let saneado = normalizarNfkc(texto);
  for (const p of [
    ...PATRONES_TOKEN,
    ...PATRONES_TELEFONO,
    ...PATRONES_DOCUMENTO.slice(0, 3),
  ]) {
    p.lastIndex = 0;
    saneado = saneado.replace(p, "[dato omitido]");
  }
  return saneado;
}
