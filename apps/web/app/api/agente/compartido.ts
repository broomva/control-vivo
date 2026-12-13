import { ROLES_AGENTE, type RolWa } from "@/lib/agente";
import { baseValida } from "@/lib/agente/enlaces";
import { exigirSesionLectura, respuestaError } from "../lecturas/compartido";

/**
 * Solo la credencial del agente del producto (`service_agent`, por token)
 * entra a estas rutas. El espacio sale de la sesión del token, nunca de la
 * petición. Cualquier otra sesión recibe 401.
 */
export async function exigirAgente(
  solicitud: Request,
): Promise<{ workspaceId: string } | { respuesta: Response }> {
  const acceso = await exigirSesionLectura(solicitud);
  if ("respuesta" in acceso) return acceso;
  // La procedencia, no solo el rol: únicamente el camino del token.
  if (
    acceso.sesion.procedencia !== "token" ||
    acceso.sesion.usuario.rol !== "service_agent"
  ) {
    return {
      respuesta: respuestaError(
        "SOLO_AGENTE",
        "Esta ruta es solo para el agente del producto.",
        401,
      ),
    };
  }
  return { workspaceId: acceso.sesion.workspaceId };
}

export function esRolAgente(valor: unknown): valor is RolWa {
  return (
    typeof valor === "string" &&
    (ROLES_AGENTE as readonly string[]).includes(valor)
  );
}

/**
 * La base de los enlaces: solo configuración del servidor, nunca la petición
 * (ni `Host`, ni `X-Forwarded-*`, ni `Forwarded`). En orden:
 * `CONTROL_VIVO_URL_PUBLICA`, `BETTER_AUTH_URL` y
 * `VERCEL_PROJECT_PRODUCTION_URL` (que Vercel da sin esquema). Nulo si
 * ninguna es una URL http(s) válida: la ruta responde 503.
 */
export function urlBaseConfigurada(
  entorno: Record<string, string | undefined> = process.env,
): string | null {
  const produccion = entorno.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const candidatas = [
    entorno.CONTROL_VIVO_URL_PUBLICA?.trim(),
    entorno.BETTER_AUTH_URL?.trim(),
    produccion ? `https://${produccion}` : undefined,
  ];
  for (const candidata of candidatas) {
    if (!candidata) continue;
    try {
      return baseValida(candidata).origin;
    } catch {}
  }
  return null;
}

export function sinUrlPublica(): Response {
  return respuestaError(
    "SIN_URL_PUBLICA",
    "El servidor no tiene una URL pública configurada para los enlaces.",
    503,
  );
}
