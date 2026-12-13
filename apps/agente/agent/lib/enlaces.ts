import { urlBaseControlVivo } from "./cliente";

/**
 * Constructor único de enlaces públicos y autenticados para el agente.
 *
 * Regla de salida (Class A): ningún URL generado por el modelo llega al
 * usuario tal cual. `formatearRespuestaWhatsApp` elimina toda URL presente en
 * el texto del modelo y adjunta únicamente enlaces construidos por esta misma
 * función a partir de una lista blanca de rutas del mismo origen y parámetros
 * públicos conocidos.
 */

export type VistaPublica =
  | "inicio"
  | "constancia"
  | "seguimiento"
  | "atlas"
  | "atlas_flujo"
  | "atlas_territorio"
  | "atlas_proveedores";

export interface ParametrosEnlacePublico {
  /** Identificador del aportante para constancia, seguimiento o filtro en `/`. */
  actorId?: string;
  /**
   * Slug del nombre público del rubro para `?rubro=<clave>` en `/` (ej.
   * `agua-y-saneamiento`, `alimentacion`, `salud`, `alojamiento-temporal`,
   * `ayuda-humanitaria-no-alimentaria`, `remocion-de-escombros-y-demoliciones`,
   * `servicios-publicos-y-energia`, `vias-y-transporte`, `educacion`,
   * `logistica-y-operacion`, `reserva`). Nunca se emite un código de rubro.
   */
  rubro?: string;
  /** Estado del dinero o ejecución para filtro contextual en `/`. */
  estado?: string;
}

/**
 * Mapa único de nombres de parámetros de consulta en `/` (vista ciudadana y de
 * donantes). Ajustar aquí cuando el carril de `/` fije sus nombres finales.
 */
export const PARAMETROS_VISTA_INICIO = {
  actorId: "aportante",
  rubro: "rubro",
  estado: "estado",
} as const;

const SEGMENTO_SEGURO = /^[a-zA-Z0-9._-]{1,120}$/;
const SLUG_RUBRO_PUBLICO = /^[a-z]+(?:-[a-z]+)*$/;

function limpiarParametroPublico(
  valor: string | null | undefined,
): string | undefined {
  const limpio = valor?.trim();
  if (!limpio || limpio.length > 120) {
    return undefined;
  }
  return SEGMENTO_SEGURO.test(limpio) ? limpio : undefined;
}

/**
 * Solo acepta slugs del nombre público del rubro en minúsculas con guiones;
 * rechaza códigos internos de rubro (como `AGU-01` o cualquier cadena con
 * dígitos o mayúsculas) para no emitirlos nunca en enlaces públicos.
 */
function limpiarClaveRubro(
  valor: string | null | undefined,
): string | undefined {
  const limpio = valor?.trim();
  if (!limpio || limpio.length > 120) {
    return undefined;
  }
  return SLUG_RUBRO_PUBLICO.test(limpio) ? limpio : undefined;
}

export function enlacePublico(
  vista: VistaPublica,
  params: ParametrosEnlacePublico = {},
  env: Record<string, string | undefined> = process.env,
): string {
  const base = urlBaseControlVivo(env);

  switch (vista) {
    case "inicio": {
      const consulta = new URLSearchParams();
      const actorId = limpiarParametroPublico(params.actorId);
      const rubro = limpiarClaveRubro(params.rubro);
      const estado = limpiarParametroPublico(params.estado);
      if (actorId) consulta.set(PARAMETROS_VISTA_INICIO.actorId, actorId);
      if (rubro) consulta.set(PARAMETROS_VISTA_INICIO.rubro, rubro);
      if (estado) consulta.set(PARAMETROS_VISTA_INICIO.estado, estado);
      const qs = consulta.toString();
      return qs ? `${base}/?${qs}` : `${base}/`;
    }
    case "constancia": {
      const actorId = limpiarParametroPublico(params.actorId);
      return actorId
        ? `${base}/constancia/${encodeURIComponent(actorId)}`
        : `${base}/`;
    }
    case "seguimiento": {
      const actorId = limpiarParametroPublico(params.actorId);
      return actorId
        ? `${base}/constancia/${encodeURIComponent(actorId)}/seguimiento`
        : `${base}/`;
    }
    case "atlas":
      return `${base}/atlas`;
    case "atlas_flujo":
      return `${base}/atlas?vista=flujo`;
    case "atlas_territorio":
      return `${base}/atlas?vista=territorio`;
    case "atlas_proveedores":
      return `${base}/atlas?vista=proveedores`;
  }
}

export type VistaMesa = "inicio" | "alertas" | "acciones" | "espina" | "atlas";

export function enlaceMesa(
  vista: VistaMesa,
  env: Record<string, string | undefined> = process.env,
): string {
  const base = urlBaseControlVivo(env);
  switch (vista) {
    case "inicio":
      return `${base}/mesa`;
    case "alertas":
      return `${base}/mesa/alertas`;
    case "acciones":
      return `${base}/mesa/acciones`;
    case "espina":
      return `${base}/mesa/espina`;
    case "atlas":
      return `${base}/mesa/atlas`;
  }
}

export type AlcanceEnlaces = "publico" | "funcionario";

const PATRON_MARKDOWN_URL =
  /\[([^\]]*)\]\(\s*(?:https?:\/\/|www\.|\/)[^)\s]+\s*\)/giu;
const PATRON_URL_EXPLICITA = /<?(?:https?:\/\/[^\s<>()]+|www\.[^\s<>()]+)>?/giu;
const PATRON_DOMINIO_CON_RUTA =
  /(?<![a-zA-Z0-9@._/-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}(?:\/[^\s<>()]*|\?[^\s<>()]+)/giu;
const PATRON_RUTA_INTERNA_SUELTA =
  /(?<![a-zA-Z0-9._-])\/(?:mesa(?:\/[a-z0-9/_-]*)?|atlas|constancia(?:\/[a-z0-9._-]+){1,2})(?:\?[^\s<>()]+)?/giu;

function construirDesdeCandidata(
  cruda: string,
  alcance: AlcanceEnlaces,
  origenPermitido: string,
  env: Record<string, string | undefined>,
): string | null {
  const limpia = cruda.replace(/^[<([]+/u, "").replace(/[.,;:!?)\]>"']+$/u, "");
  if (!limpia) {
    return null;
  }

  let parsed: URL;
  try {
    if (limpia.startsWith("/")) {
      parsed = new URL(limpia, origenPermitido);
    } else if (/^https?:\/\//iu.test(limpia)) {
      parsed = new URL(limpia);
    } else {
      return null;
    }
  } catch {
    return null;
  }

  // Solo el mismo origen de Control Vivo; cualquier origen externo se descarta.
  if (parsed.origin !== origenPermitido) {
    return null;
  }

  const ruta = parsed.pathname.replace(/\/+$/u, "") || "/";

  // Rutas oficiales: únicamente para alcance funcionario y sin parámetros de consulta.
  if (ruta === "/mesa" || ruta.startsWith("/mesa/")) {
    if (alcance !== "funcionario") {
      return null;
    }
    if (ruta === "/mesa") return enlaceMesa("inicio", env);
    if (ruta === "/mesa/alertas") return enlaceMesa("alertas", env);
    if (ruta === "/mesa/acciones") return enlaceMesa("acciones", env);
    if (ruta === "/mesa/espina") return enlaceMesa("espina", env);
    if (ruta === "/mesa/atlas") return enlaceMesa("atlas", env);
    return null;
  }

  // Vista ciudadana / donantes en `/`: solo conserva los parámetros públicos conocidos.
  if (ruta === "/") {
    const actorId = parsed.searchParams.get(PARAMETROS_VISTA_INICIO.actorId);
    const rubro = parsed.searchParams.get(PARAMETROS_VISTA_INICIO.rubro);
    const estado = parsed.searchParams.get(PARAMETROS_VISTA_INICIO.estado);
    return enlacePublico(
      "inicio",
      {
        actorId: actorId ?? undefined,
        rubro: rubro ?? undefined,
        estado: estado ?? undefined,
      },
      env,
    );
  }

  // Vistas del Atlas público: solo `vista` en la lista blanca cerrada.
  if (ruta === "/atlas") {
    const vista = parsed.searchParams.get("vista")?.trim();
    if (vista === "flujo") return enlacePublico("atlas_flujo", {}, env);
    if (vista === "territorio")
      return enlacePublico("atlas_territorio", {}, env);
    if (vista === "proveedores") {
      return enlacePublico("atlas_proveedores", {}, env);
    }
    return enlacePublico("atlas", {}, env);
  }

  // Constancia y seguimiento del aportante: sin query string, segmento validado.
  const matchSeguimiento = /^\/constancia\/([^/]+)\/seguimiento$/u.exec(ruta);
  if (matchSeguimiento) {
    const id = limpiarParametroPublico(decodeURIComponent(matchSeguimiento[1]));
    return id ? enlacePublico("seguimiento", { actorId: id }, env) : null;
  }
  const matchConstancia = /^\/constancia\/([^/]+)$/u.exec(ruta);
  if (matchConstancia) {
    const id = limpiarParametroPublico(decodeURIComponent(matchConstancia[1]));
    return id ? enlacePublico("constancia", { actorId: id }, env) : null;
  }

  return null;
}

/**
 * Elimina TODA URL o ruta embebida en el texto generado por el modelo y
 * adjunta únicamente enlaces reconstruidos desde la lista blanca del rol
 * (mismo origen, rutas permitidas y únicamente parámetros públicos conocidos).
 */
export function formatearRespuestaWhatsApp(
  textoModelo: string,
  alcance: AlcanceEnlaces,
  env: Record<string, string | undefined> = process.env,
): { texto: string; enlaces: string[] } {
  const base = urlBaseControlVivo(env);
  const origenPermitido = new URL(base).origin;

  const candidatas: string[] = [];
  for (const m of textoModelo.matchAll(PATRON_URL_EXPLICITA)) {
    candidatas.push(m[0]);
  }
  for (const m of textoModelo.matchAll(PATRON_RUTA_INTERNA_SUELTA)) {
    candidatas.push(m[0]);
  }

  const enlacesConstruidos: string[] = [];
  for (const candidata of candidatas) {
    const construida = construirDesdeCandidata(
      candidata,
      alcance,
      origenPermitido,
      env,
    );
    if (construida && !enlacesConstruidos.includes(construida)) {
      enlacesConstruidos.push(construida);
    }
    if (enlacesConstruidos.length >= 4) {
      break;
    }
  }

  // Garantiza siempre el enlace por defecto del rol.
  if (alcance === "publico") {
    if (enlacesConstruidos.length === 0) {
      enlacesConstruidos.push(enlacePublico("atlas", {}, env));
    }
  } else {
    const tieneMesa = enlacesConstruidos.some((e) =>
      new URL(e).pathname.startsWith("/mesa"),
    );
    if (!tieneMesa) {
      enlacesConstruidos.unshift(enlaceMesa("alertas", env));
    }
  }

  // Elimina toda URL del cuerpo del texto del modelo: nunca pasa una URL cruda.
  const sinUrls = textoModelo
    .replace(PATRON_MARKDOWN_URL, "$1")
    .replace(PATRON_URL_EXPLICITA, "")
    .replace(PATRON_DOMINIO_CON_RUTA, "")
    .replace(PATRON_RUTA_INTERNA_SUELTA, "");
  const cuerpoLimpio = sinUrls
    .split(/\r?\n/u)
    .map((linea) => linea.replace(/\s+/gu, " ").trim())
    .filter((linea) => linea.length > 0)
    .join("\n")
    .replace(/[:\s]+$/u, "")
    .trim();

  const etiqueta =
    alcance === "funcionario"
      ? "Mesa de Control (requiere inicio de sesión)"
      : "Consulta pública";
  const lineaEnlaces = `${etiqueta}: ${enlacesConstruidos.join(" · ")}`;
  const textoFinal = cuerpoLimpio
    ? `${cuerpoLimpio}\n${lineaEnlaces}`
    : lineaEnlaces;

  return {
    texto: textoFinal,
    enlaces: enlacesConstruidos,
  };
}
