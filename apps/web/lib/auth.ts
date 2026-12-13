/**
 * Acceso con Better Auth sobre la misma PostgreSQL, con el driver `pg`.
 *
 * Cada usuario tiene un `rol` de la ontología (o `ciudadano`, sin rol en la
 * Mesa) y un `workspaceId`. Los dos salen siempre de la fila del usuario en la
 * base: nunca de la petición. No hay registro público con correo y clave.
 *
 * Variables: BETTER_AUTH_SECRET y BETTER_AUTH_URL.
 */
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { phoneNumber } from "better-auth/plugins";
import type { Pool } from "pg";
import {
  enviarCodigo,
  googleConfigurado,
  nuevoCiudadano,
} from "./acceso-proveedores";
import { normalizarTelefono } from "./acceso-telefono";
import { obtenerPoolAuth } from "./db";

import { WORKSPACE_CIUDADANO } from "./workspace";

export interface OpcionesAuth {
  enviarOTP?: (datos: { phoneNumber: string; code: string }) => Promise<void>;
  pool?: Pool;
  /** Falso en pruebas: el límite de intentos usa la IP y no hay IP. */
  limitarIntentos?: boolean;
}

/** Intentos de ingreso con clave por IP y minuto, antes de pedir esperar. */
export const MAXIMO_INTENTOS_POR_MINUTO = 5;

export function crearAuth(opciones: OpcionesAuth = {}) {
  const google = googleConfigurado();
  return betterAuth({
    appName: "Control Vivo",
    database: opciones.pool ?? obtenerPoolAuth(),
    emailAndPassword: { enabled: true, disableSignUp: true },
    socialProviders: google ? { google } : {},
    databaseHooks: {
      user: { create: { before: async (user) => nuevoCiudadano(user) } },
    },
    rateLimit: {
      enabled: opciones.limitarIntentos ?? process.env.NODE_ENV !== "test",
      storage: "database",
      modelName: "auth_rate_limit",
      window: 60,
      max: 30,
      customRules: {
        "/phone-number/send-otp": { window: 60, max: 3 },
        "/sign-in/email": { window: 60, max: MAXIMO_INTENTOS_POR_MINUTO },
      },
    },
    user: {
      modelName: "auth_user",
      additionalFields: {
        rol: {
          type: "string",
          required: true,
          input: false,
          defaultValue: "ciudadano",
        },
        workspaceId: {
          type: "string",
          required: true,
          input: false,
          defaultValue: WORKSPACE_CIUDADANO,
        },
      },
    },
    session: { modelName: "auth_session", expiresIn: 60 * 60 * 12 },
    account: {
      modelName: "auth_account",
      accountLinking: { enabled: true, trustedProviders: ["google"] },
    },
    verification: { modelName: "auth_verification" },
    plugins: [
      phoneNumber({
        sendOTP: opciones.enviarOTP ?? ((datos) => enviarCodigo(datos)),
        phoneNumberValidator: (n) => normalizarTelefono(n) === n,
        signUpOnVerification: {
          getTempEmail: (n) => n.slice(1) + "@telefono.invalid",
          getTempName: () => "Ciudadano",
        },
        otpLength: 6,
        expiresIn: 300,
        allowedAttempts: 3,
      }),
      nextCookies(),
    ],
  });
}

export const auth = crearAuth();
