/**
 * Tipos de `actor.registrar` (`TIPOS_ACTOR`) que solo pueden ser una persona
 * jurídica: entidades públicas, ONG y cooperantes. `privado` queda fuera:
 * un donante privado puede ser una persona natural.
 */
export const TIPOS_ACTOR_PERSONA_JURIDICA = [
  "publico",
  "ong",
  "cooperante",
] as const;

export const ETIQUETA_PERSONA_NATURAL = "Persona natural";
export const ETIQUETA_NOMBRE_RESERVADO = "Nombre reservado";

/** El registro persistido de una parte, sin normalizar. */
export type RegistroParte =
  | {
      clase: "aportante";
      id: string;
      nombre: string;
      /** Columna `actores.tipo`, tal como está guardada. */
      tipo: unknown;
    }
  | {
      clase: "proveedor";
      id: string;
      nombre: string;
      /** Columna `proveedores.verificacion` (jsonb) o descriptor de instantánea, tal como está guardado. */
      verificacion: unknown;
      /** Solo desde el evento de inscripción del importador SECOP, nunca del JSON recibido. */
      inscripcionSecop?: boolean;
    };

function esObjetoPlano(valor: unknown): valor is Record<string, unknown> {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) {
    return false;
  }
  const proto = Object.getPrototypeOf(valor);
  return proto === Object.prototype || proto === null;
}

const SEPARADOR_ENTRE_DIGITOS = String.raw`[.,\-/\s\u00a0()']`;
const CORRIDA_NUMERICA = String.raw`\d+(?:${SEPARADOR_ENTRE_DIGITOS}+\d+)*`;
const MONTO_CON_PREFIJO = new RegExp(
  String.raw`(?:US\$|\$|\bCOP\b)[\s\u00a0]*${CORRIDA_NUMERICA}`,
  "gi",
);
const MONTO_CON_SUFIJO = new RegExp(
  String.raw`${CORRIDA_NUMERICA}[\s\u00a0]*(?:\bCOP\b|\bpesos\b|\bmillones\b)`,
  "gi",
);
const REF_CONTRATO_SECOP = /\bCO\d+\.[A-Z]+\.\d+\b/gi;
const RE_SEPARADOR_ENTRE_DIGITOS = /(\d)[.,\-/\s\u00a0()']+(\d)/g;

/** Normaliza NFKC y convierte cualquier dígito decimal Unicode (`\p{Nd}`) a ASCII 0-9. */
function normalizarDigitosAscii(texto: string): string {
  const nfkc = texto.normalize("NFKC");
  let salida = "";
  for (const ch of nfkc) {
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;
    if (cp >= 0x30 && cp <= 0x39) {
      salida += ch;
      continue;
    }
    if (/\p{Nd}/u.test(ch)) {
      let inicio = cp;
      while (inicio > 0 && /\p{Nd}/u.test(String.fromCodePoint(inicio - 1))) {
        inicio -= 1;
      }
      salida += String((cp - inicio) % 10);
      continue;
    }
    salida += ch;
  }
  return salida;
}

/**
 * Predicado único para detectar números de documento en cualquier texto público:
 * normaliza NFKC y dígitos Unicode `\p{Nd}` a ASCII, protege montos de dinero
 * (`$`, `US$`, `COP`, `pesos`, `millones`), elimina separadores entre dígitos
 * (`. , - / espacio NBSP ( ) '`) y devuelve `true` si queda una secuencia de
 * 5 o más dígitos.
 */
export function contieneNumeroDocumento(texto: string): boolean {
  let s = normalizarDigitosAscii(texto);
  s = s
    .replace(MONTO_CON_PREFIJO, " ")
    .replace(MONTO_CON_SUFIJO, " ")
    .replace(REF_CONTRATO_SECOP, " ");
  let anterior: string;
  do {
    anterior = s;
    s = s.replace(RE_SEPARADOR_ENTRE_DIGITOS, "$1$2");
  } while (s !== anterior);
  return /\d{5,}/.test(s);
}

/** Clasificación de las lecturas operativas. Los marcadores contradictorios
 * impiden afirmar que sea jurídica, sin alterar el nombre de la fuente. */
export function esPersonaJuridica(registro: RegistroParte): boolean {
  if (registro.clase === "aportante") {
    const tipo = registro.tipo;
    return (
      typeof tipo === "string" &&
      (TIPOS_ACTOR_PERSONA_JURIDICA as readonly string[]).includes(tipo)
    );
  }
  const verificacion = registro.verificacion;
  if (
    typeof verificacion !== "object" ||
    verificacion === null ||
    Array.isArray(verificacion)
  ) {
    return false;
  }
  const rec = verificacion as Record<string, unknown>;
  const importada =
    registro.inscripcionSecop === true && rec.tipoPersona == null;
  if (!importada && rec.tipoPersona !== "juridica") {
    return false;
  }
  for (const campo of ["tipoDocumento", "tipo_documento", "document_type"]) {
    if (rec[campo] != null && rec[campo] !== "NIT") return false;
  }
  if (
    "esPersonaJuridica" in rec &&
    rec.esPersonaJuridica !== undefined &&
    rec.esPersonaJuridica !== true
  ) {
    return false;
  }
  if ("tipo" in rec && rec.tipo !== undefined && rec.tipo !== "juridica") {
    return false;
  }
  if (
    "clasificacion" in rec &&
    rec.clasificacion !== undefined &&
    rec.clasificacion !== "juridica_verificada"
  ) {
    return false;
  }
  return true;
}

export interface ProveedorVerificable {
  id: string;
  tipo: string;
  nombre?: string | null;
  clasificacion?: string;
  tipoDocumento?: string | null;
  verificacion?: unknown;
  [clave: string]: unknown;
}

/**
 * Extrae dígitos ASCII de un NIT de organización. Devuelve null cuando el valor
 * falta o no corresponde a un número válido (entre 5 y 15 dígitos sin cero inicial).
 */
export function normalizarNitPublico(valor: string | undefined): string | null {
  if (!valor) return null;
  const digitos = normalizarDigitosAscii(valor).replace(/[\s.-]+/g, "");
  return /^[1-9]\d{4,14}$/.test(digitos) ? digitos : null;
}

const CLAVE_TIPO_DOCUMENTO = /tipo.?doc|document.?type|tipo.?identificacion/i;

function normalizarTipoDocumentoNit(valor: unknown): boolean {
  if (typeof valor !== "string") return false;
  const limpio = valor
    .trim()
    .normalize("NFKC")
    .replace(/[\s.-]+/g, "")
    .toUpperCase();
  return limpio === "NIT";
}

function recolectarMarcadoresDocumento(
  raiz: unknown,
  profundidadMax = 3,
): unknown[] {
  const marcadores: unknown[] = [];
  const visitados = new WeakSet<object>();

  function recorrer(nodo: unknown, profundidad: number) {
    if (nodo === null || typeof nodo !== "object") return;
    if (visitados.has(nodo)) return;
    visitados.add(nodo);

    if (Array.isArray(nodo)) {
      if (profundidad < profundidadMax) {
        for (const item of nodo) recorrer(item, profundidad + 1);
      }
      return;
    }

    for (const [clave, valor] of Object.entries(
      nodo as Record<string, unknown>,
    )) {
      if (CLAVE_TIPO_DOCUMENTO.test(clave) && valor !== undefined) {
        marcadores.push(valor);
      }
      if (
        profundidad < profundidadMax &&
        valor !== null &&
        typeof valor === "object"
      ) {
        recorrer(valor, profundidad + 1);
      }
    }
  }

  recorrer(raiz, 0);
  return marcadores;
}

function esClasificacionJuridica(valor: unknown): boolean {
  return valor === undefined || valor === "juridica_verificada";
}

function elegirMarcador<T>(
  valores: readonly unknown[],
  esValido: (valor: unknown) => boolean,
): T | undefined {
  let valido: unknown;
  for (const valor of valores) {
    if (valor === undefined) continue;
    if (!esValido(valor)) return valor as T;
    valido = valor;
  }
  return valido as T | undefined;
}

/**
 * Predicado único compartido entre el saneador de instantáneas y la exportación
 * OCDS: recorre el proveedor hasta profundidad 3 recolectando toda clave de tipo
 * de documento (`/tipo.?doc|document.?type|tipo.?identificacion/i`), falla
 * cerrado si no existe al menos un marcador o si alguno no normaliza a `NIT`,
 * y exige que la evidencia RUES y de persona jurídica se cumpla.
 */
export function esProveedorJuridicoVerificado(
  proveedor: ProveedorVerificable,
  nitsVerificados?: ReadonlySet<string>,
): boolean {
  const nit = normalizarNitPublico(proveedor.id);
  if (!nit) return false;
  const enRegistroVerificado =
    nitsVerificados === undefined ? true : nitsVerificados.has(nit);
  if (!enRegistroVerificado) return false;

  if (
    proveedor.verificacion != null &&
    !esObjetoPlano(proveedor.verificacion)
  ) {
    return false;
  }

  const marcadores = recolectarMarcadoresDocumento(proveedor, 3);
  if (
    marcadores.length === 0 ||
    !marcadores.every(normalizarTipoDocumentoNit)
  ) {
    return false;
  }

  const extra =
    (proveedor.verificacion as Record<string, unknown> | null | undefined) ??
    {};
  const clasificacion = elegirMarcador(
    [proveedor.clasificacion, extra.clasificacion],
    esClasificacionJuridica,
  );
  const evidencia: Record<string, unknown> = {
    ...extra,
    tipoDocumento: "NIT",
    tipo_documento: "NIT",
    document_type: "NIT",
    tipoPersona:
      extra.tipoPersona !== undefined && extra.tipoPersona !== "juridica"
        ? extra.tipoPersona
        : proveedor.tipo,
    tipo:
      extra.tipo !== undefined && extra.tipo !== "juridica"
        ? extra.tipo
        : proveedor.tipo,
    ...(clasificacion !== undefined ? { clasificacion } : {}),
    esPersonaJuridica:
      "esPersonaJuridica" in extra &&
      extra.esPersonaJuridica !== undefined &&
      extra.esPersonaJuridica !== true
        ? extra.esPersonaJuridica
        : enRegistroVerificado,
  };
  return esPersonaJuridica({
    clase: "proveedor",
    id: proveedor.id,
    nombre: proveedor.nombre ?? "",
    verificacion: evidencia,
  });
}

export interface PartePublica {
  id: string;
  nombre: string;
  publica: boolean;
}

/** Algunas fuentes ponen un documento o identificador en el campo del nombre. */
export function nombrePublicable(registro: RegistroParte): boolean {
  const limpio = registro.nombre.trim();
  if (limpio.length === 0) return false;
  if (/^[\d.,\-/\s\u00a0()']+$/.test(limpio)) return false;
  return !contieneNumeroDocumento(limpio);
}

/** Proyección pública: el nombre se conserva tal como vino, nunca un documento. */
export function partePublica(registro: RegistroParte): PartePublica {
  const publica = nombrePublicable(registro);
  return {
    id: registro.id,
    nombre: publica ? registro.nombre : "",
    publica,
  };
}
