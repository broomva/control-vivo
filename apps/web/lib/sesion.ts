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
 *   3. Solo en desarrollo o pruebas fuera de un despliegue
 *      (cabecerasDemoPermitidas), la cabecera `x-demo-rol`, para scripts y
 *      pruebas sin navegador. Nunca da la identidad de servicio: esa solo
 *      sale del token (paso 2).
 *
 * Cada sesión dice de qué camino salió (`procedencia`), para que una ruta
 * pueda exigir uno en particular.
 *
 * El workspace que sale de cualquiera de los tres se valida y se pasa a
 * minúsculas en sesionDesdeCabeceras.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import type { Usuario } from "@control-vivo/kernel";
import { ROLES, type Rol } from "@control-vivo/ontology";
import { headers } from "next/headers";
import { auth } from "./auth";

import { WORKSPACE_DEMO } from "./workspace";
export { WORKSPACE_DEMO };

/** Largo mínimo del token del agente. Uno más corto apaga ese camino. */
export const LARGO_MINIMO_TOKEN = 32;

export type Procedencia = "navegador" | "token" | "demo";

export interface Sesion {
  usuario: Usuario;
  workspaceId: string;
  nombre: string;
  procedencia: Procedencia;
}

export function esRol(valor: unknown): valor is Rol {
  return typeof valor === "string" && ROLES.includes(valor as Rol);
}

/** Los roles que acepta la cabecera de demostración: todos menos el servicio. */
export const ROLES_DEMO: readonly Rol[] = ROLES.filter(
  (rol) => rol !== "service_agent",
);

function esRolDemo(valor: unknown): valor is Rol {
  return typeof valor === "string" && ROLES_DEMO.includes(valor as Rol);
}

/** Lo que el resolvedor lee del entorno. Se inyecta para poder probarlo. */
export interface Entorno {
  NODE_ENV?: string;
  CONTROL_VIVO_AGENTE_TOKEN?: string;
  CONTROL_VIVO_AGENTE_WORKSPACE?: string;
  VERCEL?: string;
  VERCEL_ENV?: string;
}

/**
 * Las cabeceras de demostración solo valen en una máquina de desarrollo o en
 * pruebas: NODE_ENV exactamente "development" o "test" y ningún rastro de un
 * despliegue (VERCEL, VERCEL_ENV). Un NODE_ENV ausente no las enciende.
 */
export function cabecerasDemoPermitidas(entorno: Entorno): boolean {
  return (
    (entorno.NODE_ENV === "development" || entorno.NODE_ENV === "test") &&
    !entorno.VERCEL &&
    !entorno.VERCEL_ENV
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Forma canónica del id de un workspace: un UUID en minúsculas. La espina
 * mete el id en el hash de cada evento, así que "ABC…" y "abc…" no pueden
 * convivir. Lo que no es un UUID se rechaza.
 */
export function normalizarWorkspace(valor: unknown): string | undefined {
  if (typeof valor !== "string" || !UUID.test(valor.trim())) {
    return undefined;
  }
  return valor.trim().toLowerCase();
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
function credencialAgente(
  cabeceras: Headers,
  entorno: Entorno,
): true | null | undefined {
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
  return true;
}

function espacioAgente(entorno: Entorno) {
  const id = normalizarWorkspace(entorno.CONTROL_VIVO_AGENTE_WORKSPACE);
  return id === WORKSPACE_DEMO ? undefined : id;
}

export function errorConfiguracionAgente(
  cabeceras: Headers,
  entorno: Entorno = process.env,
) {
  if (!credencialAgente(cabeceras, entorno) || espacioAgente(entorno)) return;
  return Response.json(
    {
      error: {
        codigo: "WORKSPACE_AGENTE_NO_CONFIGURADO",
        mensaje:
          "Configure CONTROL_VIVO_AGENTE_WORKSPACE con el UUID del espacio operativo.",
      },
    },
    { status: 503, headers: { "cache-control": "no-store" } },
  );
}

async function sesionSinNormalizar(
  cabeceras: Headers,
  leerSesionReal: LeerSesionReal,
  entorno: Entorno,
): Promise<Sesion | undefined> {
  const real = await leerSesionReal(cabeceras);
  if (real) {
    const { rol, workspaceId } = real.user;
    // La identidad del agente solo existe con el token (paso 2). Una sesión
    // de navegador con rol service_agent no vale, aunque la cuenta exista.
    if (rol === "service_agent") {
      return undefined;
    }
    if (esRol(rol) && typeof workspaceId === "string") {
      return {
        usuario: { id: real.user.id, rol },
        workspaceId,
        nombre: real.user.name,
        procedencia: "navegador",
      };
    }
    return undefined;
  }
  const agente = credencialAgente(cabeceras, entorno);
  if (agente !== undefined) {
    const workspaceId = espacioAgente(entorno);
    if (!agente || !workspaceId) return undefined;
    return {
      usuario: { id: "agente", rol: "service_agent" },
      workspaceId,
      nombre: "Agente de Control Vivo",
      procedencia: "token",
    };
  }
  if (!cabecerasDemoPermitidas(entorno)) {
    return undefined;
  }
  const rol = cabeceras.get("x-demo-rol");
  if (!esRolDemo(rol)) {
    return undefined;
  }
  return {
    usuario: { id: `demo-${rol}`, rol },
    workspaceId: cabeceras.get("x-workspace-id") ?? WORKSPACE_DEMO,
    nombre: rol,
    procedencia: "demo",
  };
}

/**
 * Única salida de los tres caminos: aquí se valida y se pasa a minúsculas el
 * workspace. Toda escritura de la aplicación entra por la ruta de acciones,
 * que solo obtiene el workspace de aquí. Un workspace que no es UUID deja la
 * petición sin sesión.
 */
export async function sesionDesdeCabeceras(
  cabeceras: Headers,
  leerSesionReal: LeerSesionReal = leerSesionBetterAuth,
  entorno: Entorno = process.env,
): Promise<Sesion | undefined> {
  const sesion = await sesionSinNormalizar(cabeceras, leerSesionReal, entorno);
  if (!sesion) {
    return undefined;
  }
  const workspaceId = normalizarWorkspace(sesion.workspaceId);
  if (workspaceId === WORKSPACE_DEMO && sesion.procedencia === "navegador")
    return undefined;
  return workspaceId ? { ...sesion, workspaceId } : undefined;
}

export async function resolverSesion(
  solicitud: Request,
): Promise<Sesion | undefined> {
  return sesionDesdeCabeceras(solicitud.headers);
}

/** La sesión de la petición en curso, para componentes de servidor. */
export async function sesionActual(): Promise<Sesion | undefined> {
  const sesion = await sesionDesdeCabeceras(await headers());
  return sesion?.workspaceId === WORKSPACE_DEMO ? undefined : sesion;
}
