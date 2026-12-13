import { createHash } from "node:crypto";
import { urlBaseControlVivo } from "./cliente";

/**
 * Constructor único de enlaces públicos y autenticados (Class A + Class B).
 *
 * Reglas innegociables:
 * 1. Ningún texto generado por el modelo se copia jamás a una URL ni a la traza
 *    de auditoría. Todo enlace es un par cerrado `(kind, key)` donde `key` debe
 *    ser miembro exacto del conjunto que el código construyó en este turno a
 *    partir de las lecturas reales del servidor (sin expresiones regulares de
 *    forma: la membresía en el conjunto es la única prueba).
 * 2. Toda URL, dominio desnudo, prefijo `www.` o enlace Markdown que aparezca
 *    en la prosa del modelo se neutraliza antes de enviar el mensaje (filtro
 *    de mejor esfuerzo sobre la prosa; los enlaces construidos al pie son la
 *    parte garantizada).
 */

export const TIPOS_ENLACE_PUBLICO = [
  "inicio",
  "inicio_rubro",
  "inicio_aportante",
  "inicio_estado",
  "constancia",
  "seguimiento",
  "atlas",
  "atlas_flujo",
  "atlas_territorio",
  "atlas_proveedores",
] as const;

export const TIPOS_ENLACE_MESA = [
  "mesa",
  "mesa_alertas",
  "mesa_acciones",
  "mesa_espina",
  "mesa_atlas",
] as const;

export type TipoEnlacePublico = (typeof TIPOS_ENLACE_PUBLICO)[number];
export type TipoEnlaceMesa = (typeof TIPOS_ENLACE_MESA)[number];
export type TipoEnlaceConstruido = TipoEnlacePublico | TipoEnlaceMesa;

export interface ParEnlace {
  kind: TipoEnlaceConstruido;
  /** Miembro exacto del conjunto devuelto por el servidor en este turno, o null para vistas sin parámetro. */
  key: string | null;
}

export interface ConjuntoClavesServidor {
  /** Claves exactas `opciones.rubros[].clave` / `porRubro[].clave` / `compras[].rubroClave` del servidor. */
  rubros: ReadonlySet<string>;
  /** Identificadores exactos de aportantes devueltos por el servidor. */
  aportantes: ReadonlySet<string>;
  /** Estados exactos devueltos por el servidor. */
  estados: ReadonlySet<string>;
  /** Pares `(kind, key)` ofrecidos por código a partir de las lecturas ejecutadas en este turno. */
  vistasSugeridas: readonly ParEnlace[];
}

export const CONJUNTO_CLAVES_VACIO: ConjuntoClavesServidor = {
  rubros: new Set<string>(),
  aportantes: new Set<string>(),
  estados: new Set<string>(),
  vistasSugeridas: [],
};

/**
 * Mapa único de nombres de parámetros de consulta en `/` (vista ciudadana y de
 * donantes). Ajustar aquí si la vista de `/` cambia algún nombre de parámetro.
 */
export const PARAMETROS_VISTA_INICIO = {
  actorId: "aportante",
  rubro: "rubro",
  estado: "estado",
} as const;

export type AlcanceEnlaces = "publico" | "funcionario";

const SET_TIPOS_MESA = new Set<string>(TIPOS_ENLACE_MESA);

function esRegistro(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === "object" && !Array.isArray(valor);
}

/**
 * Extrae el conjunto cerrado de claves válidas (`rubros`, `aportantes`, `estados`)
 * exclusivamente desde la respuesta JSON de una lectura real del servidor.
 * Nunca analiza texto del modelo ni argumentos de herramientas.
 */
export function extraerClavesDeLecturaPublica(datos: unknown): {
  rubros: Set<string>;
  aportantes: Set<string>;
  estados: Set<string>;
} {
  const rubros = new Set<string>();
  const aportantes = new Set<string>();
  const estados = new Set<string>();

  if (!esRegistro(datos)) {
    return { rubros, aportantes, estados };
  }

  const opciones = esRegistro(datos.opciones) ? datos.opciones : null;
  if (opciones && Array.isArray(opciones.rubros)) {
    for (const item of opciones.rubros) {
      if (esRegistro(item) && typeof item.clave === "string" && item.clave) {
        rubros.add(item.clave);
      }
    }
  }
  if (opciones && Array.isArray(opciones.aportantes)) {
    for (const item of opciones.aportantes) {
      if (typeof item === "string" && item) {
        aportantes.add(item);
      } else if (esRegistro(item) && typeof item.id === "string" && item.id) {
        aportantes.add(item.id);
      }
    }
  }
  if (opciones && Array.isArray(opciones.estados)) {
    for (const item of opciones.estados) {
      if (typeof item === "string" && item) {
        estados.add(item);
      } else if (
        esRegistro(item) &&
        typeof item.clave === "string" &&
        item.clave
      ) {
        estados.add(item.clave);
      }
    }
  }

  if (Array.isArray(datos.porRubro)) {
    for (const item of datos.porRubro) {
      if (esRegistro(item) && typeof item.clave === "string" && item.clave) {
        rubros.add(item.clave);
      }
    }
  }

  if (Array.isArray(datos.compras)) {
    for (const item of datos.compras) {
      if (
        esRegistro(item) &&
        typeof item.rubroClave === "string" &&
        item.rubroClave
      ) {
        rubros.add(item.rubroClave);
      }
    }
  }

  if (Array.isArray(datos.actores)) {
    for (const item of datos.actores) {
      if (esRegistro(item) && typeof item.id === "string" && item.id) {
        aportantes.add(item.id);
      }
    }
  }

  return { rubros, aportantes, estados };
}

/**
 * Construye una URL del mismo origen exclusivamente desde un par `(kind, key)`
 * validado por membresía en `conjunto` y permitido para `alcance`.
 * Si el rol no permite el `kind` o la `key` no pertenece al conjunto devuelto
 * por el servidor en este turno, devuelve `null` (descartado).
 */
export function construirEnlaceDesdePar(
  par: ParEnlace,
  conjunto: ConjuntoClavesServidor,
  alcance: AlcanceEnlaces,
  env: Record<string, string | undefined> = process.env,
): { url: string; par: ParEnlace } | null {
  if (alcance === "publico" && SET_TIPOS_MESA.has(par.kind)) {
    return null;
  }

  const base = urlBaseControlVivo(env);

  switch (par.kind) {
    case "inicio":
      return { url: `${base}/`, par: { kind: "inicio", key: null } };
    case "inicio_rubro":
      if (par.key === null || !conjunto.rubros.has(par.key)) {
        return null;
      }
      return {
        url: `${base}/?${PARAMETROS_VISTA_INICIO.rubro}=${encodeURIComponent(par.key)}`,
        par: { kind: "inicio_rubro", key: par.key },
      };
    case "inicio_aportante":
      if (par.key === null || !conjunto.aportantes.has(par.key)) {
        return null;
      }
      return {
        url: `${base}/?${PARAMETROS_VISTA_INICIO.actorId}=${encodeURIComponent(par.key)}`,
        par: { kind: "inicio_aportante", key: par.key },
      };
    case "inicio_estado":
      if (par.key === null || !conjunto.estados.has(par.key)) {
        return null;
      }
      return {
        url: `${base}/?${PARAMETROS_VISTA_INICIO.estado}=${encodeURIComponent(par.key)}`,
        par: { kind: "inicio_estado", key: par.key },
      };
    case "constancia":
      if (par.key === null || !conjunto.aportantes.has(par.key)) {
        return null;
      }
      return {
        url: `${base}/constancia/${encodeURIComponent(par.key)}`,
        par: { kind: "constancia", key: par.key },
      };
    case "seguimiento":
      if (par.key === null || !conjunto.aportantes.has(par.key)) {
        return null;
      }
      return {
        url: `${base}/constancia/${encodeURIComponent(par.key)}/seguimiento`,
        par: { kind: "seguimiento", key: par.key },
      };
    case "atlas":
      return { url: `${base}/atlas`, par: { kind: "atlas", key: null } };
    case "atlas_flujo":
      return {
        url: `${base}/atlas?vista=flujo`,
        par: { kind: "atlas_flujo", key: null },
      };
    case "atlas_territorio":
      return {
        url: `${base}/atlas?vista=territorio`,
        par: { kind: "atlas_territorio", key: null },
      };
    case "atlas_proveedores":
      return {
        url: `${base}/atlas?vista=proveedores`,
        par: { kind: "atlas_proveedores", key: null },
      };
    case "mesa":
      return { url: `${base}/mesa`, par: { kind: "mesa", key: null } };
    case "mesa_alertas":
      return {
        url: `${base}/mesa/alertas`,
        par: { kind: "mesa_alertas", key: null },
      };
    case "mesa_acciones":
      return {
        url: `${base}/mesa/acciones`,
        par: { kind: "mesa_acciones", key: null },
      };
    case "mesa_espina":
      return {
        url: `${base}/mesa/espina`,
        par: { kind: "mesa_espina", key: null },
      };
    case "mesa_atlas":
      return {
        url: `${base}/mesa/atlas`,
        par: { kind: "mesa_atlas", key: null },
      };
  }
}

export type VistaMesa = "inicio" | "alertas" | "acciones" | "espina" | "atlas";

export function enlaceMesa(
  vista: VistaMesa,
  env: Record<string, string | undefined> = process.env,
): string {
  const mapa: Record<VistaMesa, TipoEnlaceMesa> = {
    inicio: "mesa",
    alertas: "mesa_alertas",
    acciones: "mesa_acciones",
    espina: "mesa_espina",
    atlas: "mesa_atlas",
  };
  const construido = construirEnlaceDesdePar(
    { kind: mapa[vista], key: null },
    CONJUNTO_CLAVES_VACIO,
    "funcionario",
    env,
  );
  return construido
    ? construido.url
    : `${urlBaseControlVivo(env)}/mesa/alertas`;
}

export function enlacePublicoEstatico(
  kind:
    | "inicio"
    | "atlas"
    | "atlas_flujo"
    | "atlas_territorio"
    | "atlas_proveedores",
  env: Record<string, string | undefined> = process.env,
): string {
  const construido = construirEnlaceDesdePar(
    { kind, key: null },
    CONJUNTO_CLAVES_VACIO,
    "publico",
    env,
  );
  return construido ? construido.url : `${urlBaseControlVivo(env)}/atlas`;
}

// --- Class B: neutralización de mejor esfuerzo de tokens enlazables en prosa ---

const PATRON_MARKDOWN_ENLACE = /!?\[([^\]]*)\]\([^)]*\)/giu;
const PATRON_ESQUEMA_URL =
  /<?(?:[a-z][a-z0-9+.-]{1,15}:\/\/[^\s<>()]+|(?:mailto|tel|sms|javascript|data):[^\s<>()]+)>?/giu;
const PATRON_WWW = /<?\bwww\.[^\s<>()]+>?/giu;
const PATRON_DOMINIO_DESNUDO =
  /(?:^|(?<=[\s([{"'«¡¿<]))(?:[^\s@<>()]+@)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}(?::\d{1,5})?(?:[/?#][^\s<>()\]"']*)?[.,;:!?)'"»>]*/giu;
const PATRON_RUTA_INTERNA_SUELTA =
  /(?:^|(?<=[\s([{"'«¡¿]))\/(?:mesa(?:\/[^\s<>()]*)?|atlas(?:[^\s<>()]*)?|constancia(?:\/[^\s<>()]*)?)/giu;

/**
 * Neutraliza en la prosa del modelo cualquier token que un cliente de chat
 * convertiría en enlace clickable: esquemas (`https://`, `mailto:`, etc.,
 * incluso con credenciales o mayúsculas), `www.`, dominios desnudos
 * (`label.tld`), sintaxis Markdown `[etiqueta](destino)` y rutas internas
 * sueltas. Filtro de mejor esfuerzo sobre la prosa; los enlaces construidos
 * al pie desde `(kind, key)` son la parte garantizada.
 */
export function neutralizarEnlacesEnProsa(texto: string): string {
  const sinMarkdown = texto.replace(PATRON_MARKDOWN_ENLACE, " $1 ");
  const sinTokens = sinMarkdown
    .replace(PATRON_ESQUEMA_URL, " ")
    .replace(PATRON_WWW, " ")
    .replace(PATRON_DOMINIO_DESNUDO, " ")
    .replace(PATRON_RUTA_INTERNA_SUELTA, " ");

  return sinTokens
    .split(/\r?\n/u)
    .map((linea) => linea.replace(/\s+/gu, " ").trim())
    .filter((linea) => linea.length > 0)
    .join("\n")
    .replace(/[:\s]+$/u, "")
    .trim();
}

export interface RespuestaFormateadaWhatsApp {
  texto: string;
  enlaces: string[];
  paresAuditables: ParEnlace[];
  hashRespuesta: string;
  longitudTexto: number;
}

/**
 * Formatea una respuesta saliente de WhatsApp:
 * 1. Neutraliza toda posible URL / dominio / Markdown de la prosa del modelo
 *    (ninguna URL escrita por el modelo sobrevive ni se inspecciona).
 * 2. Construye los enlaces exclusivamente desde pares `(kind, key)` validados
 *    por membresía en el conjunto de claves devuelto por el servidor en este
 *    turno (opcionalmente filtrados por índices enteros sobre los pares
 *    ofrecidos).
 * 3. Devuelve los pares `(kind, key)`, la longitud y el SHA-256 para auditoría.
 */
export function formatearRespuestaWhatsApp(
  textoModelo: string,
  alcance: AlcanceEnlaces,
  opciones: {
    conjunto?: ConjuntoClavesServidor;
    pares?: readonly ParEnlace[];
    indicesElegidos?: readonly number[];
    env?: Record<string, string | undefined>;
  } = {},
): RespuestaFormateadaWhatsApp {
  const env = opciones.env ?? process.env;
  const conjunto = opciones.conjunto ?? CONJUNTO_CLAVES_VACIO;
  const ofrecidos = opciones.pares ?? conjunto.vistasSugeridas;

  const seleccionados: ParEnlace[] =
    opciones.indicesElegidos !== undefined
      ? opciones.indicesElegidos
          .filter((i) => Number.isInteger(i) && i >= 0 && i < ofrecidos.length)
          .map((i) => ofrecidos[i])
      : [...ofrecidos];

  const urlsConstruidas: string[] = [];
  const paresAuditables: ParEnlace[] = [];
  const claveUnica = new Set<string>();

  for (const candidato of seleccionados) {
    const res = construirEnlaceDesdePar(candidato, conjunto, alcance, env);
    if (!res) {
      continue;
    }
    const id = `${res.par.kind}:${res.par.key ?? ""}`;
    if (claveUnica.has(id)) {
      continue;
    }
    claveUnica.add(id);
    urlsConstruidas.push(res.url);
    paresAuditables.push(res.par);
    if (paresAuditables.length >= 4) {
      break;
    }
  }

  // Garantiza siempre el enlace por defecto del rol construido por código.
  if (alcance === "publico") {
    if (paresAuditables.length === 0) {
      const defecto = construirEnlaceDesdePar(
        { kind: "atlas", key: null },
        conjunto,
        alcance,
        env,
      );
      if (defecto) {
        urlsConstruidas.push(defecto.url);
        paresAuditables.push(defecto.par);
      }
    }
  } else {
    const tieneMesa = paresAuditables.some((p) => SET_TIPOS_MESA.has(p.kind));
    if (!tieneMesa) {
      const defecto = construirEnlaceDesdePar(
        { kind: "mesa_alertas", key: null },
        conjunto,
        alcance,
        env,
      );
      if (defecto) {
        urlsConstruidas.unshift(defecto.url);
        paresAuditables.unshift(defecto.par);
      }
    }
  }

  const cuerpoLimpio = neutralizarEnlacesEnProsa(textoModelo);
  const etiqueta =
    alcance === "funcionario"
      ? "Mesa de Control (requiere inicio de sesión)"
      : "Consulta pública";
  const lineaEnlaces = `${etiqueta}: ${urlsConstruidas.join(" · ")}`;
  const textoFinal = cuerpoLimpio
    ? `${cuerpoLimpio}\n${lineaEnlaces}`
    : lineaEnlaces;

  const hashRespuesta = createHash("sha256")
    .update(textoFinal, "utf8")
    .digest("hex");

  return {
    texto: textoFinal,
    enlaces: urlsConstruidas,
    paresAuditables,
    hashRespuesta,
    longitudTexto: textoFinal.length,
  };
}
