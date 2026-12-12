import { resolverSesion, type Sesion } from "@/lib/sesion";

export const CABECERAS_LECTURA = {
  "cache-control": "no-store",
} as const;

export function respuestaJson(datos: unknown, status = 200): Response {
  return Response.json(datos, {
    status,
    headers: CABECERAS_LECTURA,
  });
}

export function respuestaError(
  codigo: string,
  mensaje: string,
  status: number,
): Response {
  return respuestaJson({ error: { codigo, mensaje } }, status);
}

export async function exigirSesionLectura(
  solicitud: Request,
): Promise<{ sesion: Sesion } | { respuesta: Response }> {
  const sesion = await resolverSesion(solicitud);
  if (!sesion) {
    return {
      respuesta: respuestaError(
        "SIN_SESION",
        "Inicia sesión para consultar lecturas.",
        401,
      ),
    };
  }
  return { sesion };
}

export function fechaIso(valor: Date | string): string {
  return valor instanceof Date
    ? valor.toISOString()
    : new Date(valor).toISOString();
}
