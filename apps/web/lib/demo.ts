/**
 * Ingreso de demostración con un clic. Cada rol tiene un usuario ficticio
 * (migración 030_auth.sql). Su contraseña nunca se guarda en el repositorio:
 * es un HMAC del secreto de Better Auth y del id del usuario, y su credencial
 * se crea en el primer ingreso.
 */
import { createHmac } from "node:crypto";
import type { Rol } from "@control-vivo/ontology";
import { auth } from "./auth";

/**
 * Roles con ingreso de un clic. `service_agent` no está: el agente entra con
 * su token (lib/sesion.ts), no con un botón.
 */
export const ROLES_INGRESO_DEMO = [
  "coordinador",
  "ordenador",
  "aprobador",
  "receptor",
  "auditor",
] as const satisfies readonly Rol[];
export type RolIngresoDemo = (typeof ROLES_INGRESO_DEMO)[number];

export interface EntornoDemo {
  CONTROL_VIVO_INGRESO_DEMO?: string;
  [variable: string]: string | undefined;
}

/** El ingreso de un clic solo existe si el servidor lo enciende de forma explícita. */
export function ingresoDemoActivo(entorno: EntornoDemo = process.env): boolean {
  return entorno.CONTROL_VIVO_INGRESO_DEMO === "1";
}

export function puedeEntrarComoDemo(
  rol: unknown,
  entorno: EntornoDemo = process.env,
): rol is RolIngresoDemo {
  return (
    ingresoDemoActivo(entorno) &&
    (ROLES_INGRESO_DEMO as readonly unknown[]).includes(rol)
  );
}

export function usuarioDemo(rol: Rol): { id: string; email: string } {
  return { id: `demo-${rol}`, email: `${rol}@demo.control-vivo.example` };
}

function claveDemo(usuarioId: string): string {
  const secreto = process.env.BETTER_AUTH_SECRET;
  if (!secreto) {
    throw new Error("BETTER_AUTH_SECRET no está definida");
  }
  return createHmac("sha256", secreto)
    .update(`demo:${usuarioId}`)
    .digest("hex");
}

type Contexto = Awaited<typeof auth.$context>;

/**
 * Crea la credencial del usuario la primera vez. Si dos ingresos llegan a la
 * vez, el índice único de 031 rechaza la segunda inserción; entonces se
 * reutiliza la que ganó (la clave es determinista, así que sirve igual).
 */
export async function asegurarCredencial(
  ctx: Contexto,
  id: string,
  clave: string,
): Promise<void> {
  let credencial = await ctx.internalAdapter.findCredentialAccount(id);
  if (!credencial) {
    try {
      await ctx.internalAdapter.linkAccount({
        userId: id,
        providerId: "credential",
        accountId: id,
        password: await ctx.password.hash(clave),
      });
      return;
    } catch (error) {
      credencial = await ctx.internalAdapter.findCredentialAccount(id);
      if (!credencial) {
        throw error;
      }
    }
  }
  if (
    !credencial.password ||
    !(await ctx.password.verify({ hash: credencial.password, password: clave }))
  ) {
    // El secreto cambió desde el primer ingreso: se rehace la credencial.
    await ctx.internalAdapter.updatePassword(
      id,
      await ctx.password.hash(clave),
    );
  }
}

/** Inicia la sesión del usuario de demostración del rol. Pone las cookies. */
export async function entrarComoDemo(
  rol: Rol,
  cabeceras: Headers,
  entorno: EntornoDemo = process.env,
) {
  if (!puedeEntrarComoDemo(rol, entorno)) {
    throw new Error(
      ingresoDemoActivo(entorno)
        ? `El rol ${rol} no tiene ingreso de demostración.`
        : "El ingreso de demostración está apagado (CONTROL_VIVO_INGRESO_DEMO).",
    );
  }
  const { id, email } = usuarioDemo(rol);
  const clave = claveDemo(id);
  const contexto = await auth.$context;
  const usuario = await contexto.internalAdapter.findUserById(id);
  if (!usuario) {
    throw new Error(
      `No existe el usuario de demostración ${id}. Corre bun run db:migrate.`,
    );
  }
  await asegurarCredencial(contexto, id, clave);
  await auth.api.signInEmail({
    body: { email, password: clave },
    headers: cabeceras,
  });
}
