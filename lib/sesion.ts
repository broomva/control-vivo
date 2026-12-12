/**
 * Quién firma una acción. Tres caminos, en este orden:
 *
 *   1. La sesión de Better Auth (lib/auth.ts): rol y workspace salen de la
 *      fila del usuario en el servidor.
 *   2. La credencial del agente del producto: `Authorization: Bearer <token>`
 *      comparado en tiempo constante con CONTROL_VIVO_AGENTE_TOKEN. Rol
 *      `service_agent`; el workspace sale del servidor
 *      (CONTROL_VIVO_AGENTE_WORKSPACE), nunca de la petición. Si la petición
 *      trae Authorization y no coincide, no hay sesión: no se sigue al paso 3.
 *   3. Solo fuera de producción, la cabecera `x-demo-rol`, para scripts y
 *      pruebas sin navegador.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import type { Usuario } from "@control-vivo/kernel";
import { ROLES, type Rol } from "@control-vivo/ontology";
import { headers } from "next/headers";
import { auth } from "./auth";

export const WORKSPACE_DEMO = "11111111-1111-4111-8111-111111111111";

/** Largo mínimo del token del agente. Uno más corto apaga ese camino. */
export const LARGO_MINIMO_TOKEN = 32;

export interface Sesion {
  usuario: Usuario;
  workspaceId: string;
  nombre: string;
}

export function esRol(valor: unknown): valor is Rol {
  return typeof valor === "string" && ROLES.includes(valor as Rol);
}

/** Lo que el resolvedor lee del entorno. Se inyecta para poder probarlo. */
export interface Entorno {
  NODE_ENV?: string;
  CONTROL_VIVO_AGENTE_TOKEN?: string;
  CONTROL_VIVO_AGENTE_WORKSPACE?: string;
}

/** Usuario de una sesión real, con los campos propios de Control Vivo. */
export interface UsuarioReal {
  id: string;
  name: string;
  rol?: unknown;
  workspaceId?: unknown;
}

export type LeerSesionReal = (
  cabeceras: Headers,
) => Promise<{ user: UsuarioReal } | null>;

const leerSesionBetterAuth: LeerSesionReal = (cabeceras) =>
  auth.api.getSession({ headers: cabeceras });

/** Compara en tiempo constante: los dos lados se reducen a 32 bytes. */
function tokenCoincide(recibido: string, esperado: string): boolean {
  const a = createHash("sha256").update(recibido).digest();
  const b = createHash("sha256").update(esperado).digest();
  return timingSafeEqual(a, b);
}

/**
 * Resultado del camino del agente:
 *   undefined → la petición no trae Authorization; se sigue al paso 3.
 *   null      → trae Authorization y no vale; no hay sesión.
 */
function sesionDeAgente(
  cabeceras: Headers,
  entorno: Entorno,
): Sesion | null | undefined {
  const autorizacion = cabeceras.get("authorization");
  if (autorizacion === null) {
    return undefined;
  }
  const esperado = entorno.CONTROL_VIVO_AGENTE_TOKEN ?? "";
  const partes = /^Bearer ([^\s]+)$/.exec(autorizacion.trim());
  if (
    esperado.length < LARGO_MINIMO_TOKEN ||
    !partes ||
    !tokenCoincide(partes[1], esperado)
  ) {
    return null;
  }
  return {
    usuario: { id: "agente", rol: "service_agent" },
    workspaceId: entorno.CONTROL_VIVO_AGENTE_WORKSPACE ?? WORKSPACE_DEMO,
    nombre: "Agente de Control Vivo",
  };
}

export async function sesionDesdeCabeceras(
  cabeceras: Headers,
  leerSesionReal: LeerSesionReal = leerSesionBetterAuth,
  entorno: Entorno = process.env,
): Promise<Sesion | undefined> {
  const real = await leerSesionReal(cabeceras);
  if (real) {
    const { rol, workspaceId } = real.user;
    if (esRol(rol) && typeof workspaceId === "string") {
      return {
        usuario: { id: real.user.id, rol },
        workspaceId,
        nombre: real.user.name,
      };
    }
    return undefined;
  }
  const agente = sesionDeAgente(cabeceras, entorno);
  if (agente !== undefined) {
    return agente ?? undefined;
  }
  if (entorno.NODE_ENV === "production") {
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
