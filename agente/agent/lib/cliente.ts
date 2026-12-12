/**
 * Cliente HTTP hacia la aplicación Control Vivo.
 *
 * El agente nunca toca la base de datos: solo lee por `/api/lecturas/*` y
 * escribe por `/api/actions/:actionId` bajo el rol fijo `service_agent`.
 */

const ROL_AGENTE = "service_agent";
const TIMEOUT_MS = 15_000;

export interface RespuestaControlVivo<T = unknown> {
  ok: boolean;
  status: number;
  datos: T | null;
  error?: {
    codigo: string;
    mensaje: string;
  };
}

export function urlBaseControlVivo(
  env: Record<string, string | undefined> = process.env,
): string {
  const cruda = env.CONTROL_VIVO_URL?.trim() || "http://127.0.0.1:3000";
  return cruda.replace(/\/+$/u, "");
}

export function construirCabeceras(
  env: Record<string, string | undefined> = process.env,
  conCuerpo = false,
): Record<string, string> {
  const cabeceras: Record<string, string> = {
    accept: "application/json",
    "x-demo-rol": ROL_AGENTE,
  };
  if (conCuerpo) {
    cabeceras["content-type"] = "application/json";
  }
  const workspaceId = env.CONTROL_VIVO_WORKSPACE_ID?.trim();
  if (workspaceId) {
    cabeceras["x-workspace-id"] = workspaceId;
  }
  const token = env.CONTROL_VIVO_AGENT_TOKEN?.trim();
  if (token) {
    cabeceras.authorization = `Bearer ${token}`;
    cabeceras["x-service-agent-token"] = token;
  }
  return cabeceras;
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
          ? err.mensaje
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
): Promise<RespuestaControlVivo<T>> {
  const url = new URL(`${urlBaseControlVivo()}${ruta}`);
  if (parametros) {
    for (const [llave, valor] of Object.entries(parametros)) {
      if (valor !== undefined && String(valor).trim() !== "") {
        url.searchParams.set(llave, String(valor));
      }
    }
  }

  try {
    const respuesta = await fetch(url, {
      method: "GET",
      headers: construirCabeceras(process.env, false),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const cuerpo = await leerJsonSeguro(respuesta);
    if (!respuesta.ok) {
      return {
        ok: false,
        status: respuesta.status,
        datos: (cuerpo as T) ?? null,
        error: extraerError(cuerpo, respuesta.status),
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
        mensaje: `No se pudo consultar ${ruta} en Control Vivo: ${detalle}`,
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
): Promise<RespuestaControlVivo<T>> {
  const ruta = `/api/actions/${encodeURIComponent(solicitud.actionId)}`;
  const url = `${urlBaseControlVivo()}${ruta}`;

  try {
    const respuesta = await fetch(url, {
      method: "POST",
      headers: construirCabeceras(process.env, true),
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
        error: extraerError(cuerpo, respuesta.status),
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
        mensaje: `No se pudo invocar ${ruta} en Control Vivo: ${detalle}`,
      },
    };
  }
}
