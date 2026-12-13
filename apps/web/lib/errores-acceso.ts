/**
 * Mensajes en español para los errores de Better Auth. Nunca dicen cuál de las
 * dos credenciales falló: sería una pista para quien adivina.
 */
export interface ErrorAuth {
  status?: number;
  code?: string;
  message?: string;
}

export const MENSAJE_GENERAL =
  "No pudimos iniciar la sesión. Inténtalo de nuevo en un momento.";

export function mensajeDeIngreso(error: ErrorAuth | null | undefined): string {
  if (!error) return MENSAJE_GENERAL;
  if (error.status === 429) {
    return "Hiciste demasiados intentos. Espera un minuto antes de volver a intentarlo.";
  }
  if (
    error.code === "INVALID_EMAIL_OR_PASSWORD" ||
    error.status === 401 ||
    error.status === 400
  ) {
    return "El correo o la contraseña no son correctos.";
  }
  return MENSAJE_GENERAL;
}
