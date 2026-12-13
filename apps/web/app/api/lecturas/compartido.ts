import {
  errorConfiguracionAgente,
  resolverSesion,
  type Sesion,
} from "@/lib/sesion";

export const CABECERAS_LECTURA = {
  "cache-control": "no-store",
} as const;

export type ResolvedorSesionLectura = (
  solicitud: Request,
) => Promise<Sesion | undefined>;

let resolvedorActual: ResolvedorSesionLectura = resolverSesion;

/**
 * Permite que las pruebas contra esquemas desechables (donde `public` no tiene
 * tablas `auth_*`) inyecten `sesionDesdeCabeceras` de `lib/sesion.ts` con un
 * lector de cookies nulo, siguiendo el mismo patrón de `lib/sesion.test.ts` y
 * `lib/lecturas.test.ts`. Solo disponible con `NODE_ENV === "test"`.
 */
export function usarResolvedorSesionEnPruebas(
  resolvedor: ResolvedorSesionLectura = resolverSesion,
): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error(
      "usarResolvedorSesionEnPruebas solo puede usarse en entorno de pruebas.",
    );
  }
  resolvedorActual = resolvedor;
}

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
  const sesion = await resolvedorActual(solicitud);
  if (!sesion) {
    return {
      respuesta:
        errorConfiguracionAgente(solicitud.headers) ??
        respuestaError(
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
