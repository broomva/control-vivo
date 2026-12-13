/**
 * Acceso con Better Auth sobre la misma PostgreSQL, con el driver `pg`.
 *
 * Cada usuario tiene un `rol` de la ontología y un `workspaceId`. No hay
 * registro público: los usuarios de demostración vienen de la migración
 * 030_auth.sql y entran con un clic desde /entrar (ver lib/demo.ts).
 *
 * Variables: BETTER_AUTH_SECRET y BETTER_AUTH_URL.
 */
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { obtenerPoolAuth } from "./db";

export const auth = betterAuth({
  appName: "Control Vivo",
  database: obtenerPoolAuth(),
  emailAndPassword: { enabled: true, disableSignUp: true },
  user: {
    modelName: "auth_user",
    additionalFields: {
      rol: { type: "string", required: true, input: false },
      workspaceId: { type: "string", required: true, input: false },
    },
  },
  session: { modelName: "auth_session", expiresIn: 60 * 60 * 12 },
  account: { modelName: "auth_account" },
  verification: { modelName: "auth_verification" },
  plugins: [nextCookies()],
});
