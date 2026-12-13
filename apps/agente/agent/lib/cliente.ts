/**
 * Cliente HTTP hacia la aplicación Control Vivo.
 *
 * El agente nunca toca la base de datos: solo lee por `/api/lecturas/*` y
 * escribe por `/api/actions/:actionId`. Envía únicamente
 * `Authorization: Bearer <CONTROL_VIVO_AGENTE_TOKEN>` y ninguna cabecera de
 * rol ni de workspace. El servidor (`apps/web/lib/sesion.ts`) valida ese token en
 * tiempo constante contra `CONTROL_VIVO_AGENTE_TOKEN` (mínimo 32 caracteres,
 * sin espacios) y asigna el rol `service_agent` y el espacio configurado en
 * `CONTROL_VIVO_AGENTE_WORKSPACE`.
 */

const TIMEOUT_MS = 15_000;
const NOMBRE_ENV_TOKEN = "CONTROL_VIVO_AGENTE_TOKEN";

export interface RespuestaControlVivo<T = unknown> {
  ok: boolean;
  status: number;
  datos: T | null;
  error?: {
    codigo: string;
    mensaje: string;
  };
}

export interface OpcionesHttp {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

export function urlBaseControlVivo(
  env: Record<string, string | undefined> = process.env,
): string {
  const cruda = env.CONTROL_VIVO_URL?.trim() || "http://127.0.0.1:3000";
  return cruda.replace(/\/+$/u, "");
}

export type ResultadoCabeceras =
  | { ok: true; cabeceras: Record<string, string> }
  | { ok: false; error: { codigo: string; mensaje: string } };

/**
 * Construye las cabeceras de autenticación estrictas. Nunca envía cabeceras
 * de rol ni de workspace. Si falta `CONTROL_VIVO_AGENTE_TOKEN`, falla antes
 * de abrir ninguna conexión.
 */
export function construirCabeceras(
  env: Record<string, string | undefined> = process.env,
  conCuerpo = false,
): ResultadoCabeceras {
  const token = env[NOMBRE_ENV_TOKEN]?.trim();
  if (!token) {
    return {
      ok: false,
      error: {
        codigo: "CONFIGURACION_FALTANTE",
        mensaje: `Falta la variable de entorno ${NOMBRE_ENV_TOKEN} para autenticar el agente contra Control Vivo.`,
      },
    };
  }

  const cabeceras: Record<string, string> = {
    accept: "application/json",
    authorization: `Bearer ${token}`,
  };
  if (conCuerpo) {
    cabeceras["content-type"] = "application/json";
  }
  return { ok: true, cabeceras };
}

function sanearMensaje(
  mensaje: string,
  env: Record<string, string | undefined>,
): string {
  const token = env[NOMBRE_ENV_TOKEN]?.trim();
  if (!token) {
    return mensaje;
  }
  return mensaje.split(token).join("[OCULTO]");
}

async function leerJsonSeguro(respuesta: Response): Promise<unknown> {
  const texto = await respuesta.text();
  if (!texto) {
    return null;
  }
  try {
    return JSON.parse(texto) as unknown;
  } catch {
    return { textoCrudo: texto.slice(0, 500) };
  }
}

function extraerError(
  cuerpo: unknown,
  status: number,
  env: Record<string, string | undefined>,
): { codigo: string; mensaje: string } {
  if (cuerpo && typeof cuerpo === "object" && "error" in cuerpo) {
    const err = (cuerpo as { error?: unknown }).error;
    if (err && typeof err === "object") {
      const codigo =
        "codigo" in err && typeof err.codigo === "string"
          ? err.codigo
          : `HTTP_${status}`;
      const mensaje =
        "mensaje" in err && typeof err.mensaje === "string"
          ? sanearMensaje(err.mensaje, env)
          : `Error HTTP ${status} desde Control Vivo.`;
      return { codigo, mensaje };
    }
  }
  return {
    codigo: `HTTP_${status}`,
    mensaje: `Control Vivo respondió con estado HTTP ${status}.`,
  };
}

export async function leerLectura<T = unknown>(
  ruta: string,
  parametros?: Record<string, string | number | undefined>,
  opciones: OpcionesHttp = {},
): Promise<RespuestaControlVivo<T>> {
  const env = opciones.env ?? process.env;
  const fetchFn = opciones.fetchImpl ?? globalThis.fetch;

  const auth = construirCabeceras(env, false);
  if (!auth.ok) {
    return {
      ok: false,
      status: 0,
      datos: null,
      error: auth.error,
    };
  }

  const url = new URL(`${urlBaseControlVivo(env)}${ruta}`);
  if (parametros) {
    for (const [llave, valor] of Object.entries(parametros)) {
      if (valor !== undefined && String(valor).trim() !== "") {
        url.searchParams.set(llave, String(valor));
      }
    }
  }

  try {
    const respuesta = await fetchFn(url, {
      method: "GET",
      headers: auth.cabeceras,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const cuerpo = await leerJsonSeguro(respuesta);
    if (!respuesta.ok) {
      return {
        ok: false,
        status: respuesta.status,
        datos: (cuerpo as T) ?? null,
        error: extraerError(cuerpo, respuesta.status, env),
      };
    }
    return {
      ok: true,
      status: respuesta.status,
      datos: cuerpo as T,
    };
  } catch (error) {
    const detalle =
      error instanceof Error ? error.message : "Error de red desconocido";
    return {
      ok: false,
      status: 0,
      datos: null,
      error: {
        codigo: "CONTROL_VIVO_NO_DISPONIBLE",
        mensaje: sanearMensaje(
          `No se pudo consultar ${ruta} en Control Vivo: ${detalle}`,
          env,
        ),
      },
    };
  }
}

export interface SolicitudAccionHttp {
  actionId: string;
  payload: Record<string, unknown>;
  mode: "simulate" | "commit";
  idempotencyKey: string;
}

export async function invocarAccion<T = Record<string, unknown>>(
  solicitud: SolicitudAccionHttp,
  opciones: OpcionesHttp = {},
): Promise<RespuestaControlVivo<T>> {
  const env = opciones.env ?? process.env;
  const fetchFn = opciones.fetchImpl ?? globalThis.fetch;

  const auth = construirCabeceras(env, true);
  if (!auth.ok) {
    return {
      ok: false,
      status: 0,
      datos: null,
      error: auth.error,
    };
  }

  const ruta = `/api/actions/${encodeURIComponent(solicitud.actionId)}`;
  const url = `${urlBaseControlVivo(env)}${ruta}`;

  try {
    const respuesta = await fetchFn(url, {
      method: "POST",
      headers: auth.cabeceras,
      body: JSON.stringify({
        payload: solicitud.payload,
        mode: solicitud.mode,
        idempotencyKey: solicitud.idempotencyKey,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const cuerpo = await leerJsonSeguro(respuesta);
    if (!respuesta.ok) {
      return {
        ok: false,
        status: respuesta.status,
        datos: (cuerpo as T) ?? null,
        error: extraerError(cuerpo, respuesta.status, env),
      };
    }
    return {
      ok: true,
      status: respuesta.status,
      datos: cuerpo as T,
    };
  } catch (error) {
    const detalle =
      error instanceof Error ? error.message : "Error de red desconocido";
    return {
      ok: false,
      status: 0,
      datos: null,
      error: {
        codigo: "CONTROL_VIVO_NO_DISPONIBLE",
        mensaje: sanearMensaje(
          `No se pudo invocar ${ruta} en Control Vivo: ${detalle}`,
          env,
        ),
      },
    };
  }
}
