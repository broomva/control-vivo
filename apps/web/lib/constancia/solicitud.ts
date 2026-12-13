/**
 * Una sola lectura por solicitud HTTP. `generateMetadata` y la página leen
 * por aquí, así el título y el cuerpo salen de la misma foto y nunca
 * describen documentos distintos.
 *
 * React `cache` comparte la lectura dentro de un render. Next hace un segundo
 * render en la misma solicitud cuando la página redirige o responde 404 (el
 * de la respuesta de error, con sus metadatos), y ese render abre otro
 * alcance de `cache`. Por eso la lectura además se guarda por solicitud,
 * con las cabeceras de la solicitud como llave: Next entrega el mismo objeto
 * en los dos renders.
 */
import { headers } from "next/headers";
import { cache } from "react";
import { sesionActual } from "@/lib/sesion";
import { leerPaginaDelAporte, leerSeguimientoPublico } from ".";

const porSolicitud = new WeakMap<object, Map<string, Promise<unknown>>>();

async function unaVezPorSolicitud<T>(
  llave: string,
  leer: () => Promise<T>,
): Promise<T> {
  const solicitud = await headers();
  let lecturas = porSolicitud.get(solicitud);
  if (!lecturas) {
    lecturas = new Map();
    porSolicitud.set(solicitud, lecturas);
  }
  let lectura = lecturas.get(llave) as Promise<T> | undefined;
  if (!lectura) {
    lectura = leer();
    lecturas.set(llave, lectura);
  }
  return lectura;
}

export const paginaDeLaSolicitud = cache((actorId: string) =>
  unaVezPorSolicitud(`pagina:${actorId}`, async () => {
    const sesion = await sesionActual();
    return sesion ? leerPaginaDelAporte(sesion.workspaceId, actorId) : null;
  }),
);

export const seguimientoDeLaSolicitud = cache((actorId: string) =>
  unaVezPorSolicitud(`seguimiento:${actorId}`, async () => {
    const sesion = await sesionActual();
    return sesion ? leerSeguimientoPublico(sesion.workspaceId, actorId) : null;
  }),
);
