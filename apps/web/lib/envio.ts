/**
 * El envío de una acción desde la Mesa: lo que hace el clic en "Simular" o
 * "Confirmar". Vive fuera del componente para poder probarlo sin DOM.
 *
 * Nunca rechaza: toda falla termina en una Respuesta, y `setEnCurso(null)`
 * corre siempre, así los botones vuelven a quedar habilitados.
 */

import type { Modo, ResultadoAccion } from "@control-vivo/ontology";
import {
  type Almacen,
  type Ambito,
  almacenDelNavegador,
  crearLlavero,
  desenlaceDe,
  type Llavero,
} from "./idempotencia";

export type Respuesta =
  | { tipo: "resultado"; resultado: ResultadoAccion }
  | { tipo: "error"; codigo: string; mensaje: string };

const REINTENTO = {
  recarga:
    "Si reintentas sin cambiar los datos se usa la misma llave: no se duplica. Si recargas la página, eso depende de que la llave siga guardada en este navegador.",
  pagina:
    "Si reintentas en esta página sin cambiar los datos se usa la misma llave: no se duplica. Si recargas la página, esa llave se pierde.",
};

export interface Envio {
  accionId: string;
  payload: unknown;
  modo: Modo;
  ambito: Ambito;
}

export interface Pantalla {
  setEnCurso(modo: Modo | null): void;
  setRespuesta(respuesta: Respuesta): void;
  alConfirmar(): void;
}

export interface Dependencias {
  enviarHttp?: (url: string, init: RequestInit) => Promise<Response>;
  almacen?: () => Almacen;
}

async function responder(
  { accionId, payload, modo, ambito }: Envio,
  dependencias: Dependencias,
): Promise<Respuesta> {
  const enviarHttp =
    dependencias.enviarHttp ?? ((url, init) => fetch(url, init));
  let llavero: Llavero | null = null;
  let llave: string;
  let proteccion: keyof typeof REINTENTO = "recarga";
  try {
    if (modo === "commit") {
      // La llave la guarda lib/idempotencia; solo una decisión la suelta.
      const almacen = (
        dependencias.almacen ?? (() => almacenDelNavegador().almacen)
      )();
      llavero = crearLlavero(almacen, ambito);
      const guardada = await llavero.llavePara(accionId, payload);
      llave = guardada.llave;
      proteccion = guardada.persistente ? "recarga" : "pagina";
    } else {
      // Simular no guarda nada: siempre una llave nueva.
      llave = crypto.randomUUID();
    }
  } catch {
    return {
      tipo: "error",
      codigo: "SIN_LLAVE",
      mensaje:
        "No se pudo preparar la llave que evita duplicados. La acción no se envió.",
    };
  }
  const sinResultado = (codigo: string): Respuesta => ({
    tipo: "error",
    codigo,
    mensaje:
      modo === "commit"
        ? `No sabemos si la acción quedó registrada. ${REINTENTO[proteccion]}`
        : "No se pudo completar la simulación.",
  });
  let res: Response;
  try {
    res = await enviarHttp(`/api/actions/${encodeURIComponent(accionId)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ payload, mode: modo, idempotencyKey: llave }),
    });
  } catch {
    return sinResultado("SIN_CONEXION");
  }
  const cuerpo = await res.json().catch(() => null);
  await llavero
    ?.registrar(accionId, payload, llave, desenlaceDe(cuerpo))
    .catch(() => undefined);
  if (cuerpo && typeof cuerpo.decision === "string") {
    return { tipo: "resultado", resultado: cuerpo as ResultadoAccion };
  }
  if (cuerpo && typeof cuerpo.error?.codigo === "string") {
    return {
      tipo: "error",
      codigo: cuerpo.error.codigo,
      mensaje:
        modo === "commit"
          ? `${cuerpo.error.mensaje ?? ""} ${REINTENTO[proteccion]}`
          : (cuerpo.error.mensaje ?? ""),
    };
  }
  return sinResultado(`HTTP_${res.status}`);
}

/** Lo que llama el clic. */
export async function enviarAccion(
  envio: Envio,
  pantalla: Pantalla,
  dependencias: Dependencias = {},
): Promise<void> {
  pantalla.setEnCurso(envio.modo);
  try {
    pantalla.setRespuesta(await responder(envio, dependencias));
    if (envio.modo === "commit") {
      pantalla.alConfirmar();
    }
  } catch {
    pantalla.setRespuesta({
      tipo: "error",
      codigo: "ERROR_INTERNO",
      mensaje: "No se pudo completar el envío.",
    });
  } finally {
    pantalla.setEnCurso(null);
  }
}
