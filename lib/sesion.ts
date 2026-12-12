/**
 * Quién firma una acción. La sesión real viene de Better Auth (lib/auth.ts):
 * cada usuario trae su rol y su workspace. Fuera de producción también se
 * acepta la cabecera `x-demo-rol`, para scripts y pruebas sin navegador.
 */
import type { Usuario } from "@control-vivo/kernel";
import { ROLES, type Rol } from "@control-vivo/ontology";
import { headers } from "next/headers";
import { auth } from "./auth";

export const WORKSPACE_DEMO = "11111111-1111-4111-8111-111111111111";

export interface Sesion {
  usuario: Usuario;
  workspaceId: string;
  nombre: string;
}

export function esRol(valor: unknown): valor is Rol {
  return typeof valor === "string" && ROLES.includes(valor as Rol);
}

async function sesionDesdeCabeceras(
  cabeceras: Headers,
): Promise<Sesion | undefined> {
  const real = await auth.api.getSession({ headers: cabeceras });
  if (real) {
    const { rol, workspaceId } = real.user as {
      rol?: unknown;
      workspaceId?: unknown;
    };
    if (esRol(rol) && typeof workspaceId === "string") {
      return {
        usuario: { id: real.user.id, rol },
        workspaceId,
        nombre: real.user.name,
      };
    }
    return undefined;
  }
  if (process.env.NODE_ENV === "production") {
    return undefined;
  }
  const rol = cabeceras.get("x-demo-rol");
  if (!esRol(rol)) {
    return undefined;
  }
  return {
    usuario: { id: `demo-${rol}`, rol },
    workspaceId: cabeceras.get("x-workspace-id") ?? WORKSPACE_DEMO,
    nombre: `Demo ${rol}`,
  };
}

export async function resolverSesion(
  solicitud: Request,
): Promise<Sesion | undefined> {
  return sesionDesdeCabeceras(solicitud.headers);
}

/** La sesión de la petición en curso, para componentes de servidor. */
export async function sesionActual(): Promise<Sesion | undefined> {
  return sesionDesdeCabeceras(await headers());
}
