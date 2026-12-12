/**
 * Quién firma una acción. Por ahora un usuario de demostración que llega en
 * cabeceras; el carril de autenticación lo reemplaza por la sesión real de
 * Better Auth sin cambiar esta firma.
 */
import type { Usuario } from "@control-vivo/kernel";
import { ROLES, type Rol } from "@control-vivo/ontology";

export const WORKSPACE_DEMO = "11111111-1111-4111-8111-111111111111";

export interface Sesion {
  usuario: Usuario;
  workspaceId: string;
}

export async function resolverSesion(
  solicitud: Request,
): Promise<Sesion | undefined> {
  const rol = solicitud.headers.get("x-demo-rol");
  if (!rol || !ROLES.includes(rol as Rol)) {
    return undefined;
  }
  return {
    usuario: { id: `demo-${rol}`, rol: rol as Rol },
    workspaceId: solicitud.headers.get("x-workspace-id") ?? WORKSPACE_DEMO,
  };
}
