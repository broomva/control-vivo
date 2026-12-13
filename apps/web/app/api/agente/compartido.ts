import { ROLES_AGENTE, type RolWa } from "@/lib/agente";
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
  if (acceso.sesion.usuario.rol !== "service_agent") {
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

/** La base de los enlaces: la URL pública configurada del servidor. */
export function urlBaseDelServidor(solicitud: Request): string {
  return (
    process.env.CONTROL_VIVO_URL_PUBLICA ||
    process.env.BETTER_AUTH_URL ||
    new URL(solicitud.url).origin
  );
}
