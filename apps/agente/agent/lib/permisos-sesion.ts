/**
 * Control de acceso por sesión aplicado en código (fail-closed, nunca solo en
 * instrucciones).
 *
 * - `interno`: rondas programadas (`schedule !== undefined`) o sesiones
 *   interactivas autenticadas del canal interno de `eve` (autenticador no
 *   WhatsApp presente).
 * - `whatsapp_publico`: cero herramientas del espacio de trabajo (WhatsApp
 *   opera además fuera del bucle conversacional mediante `clasificador.ts` +
 *   `POST /api/agente/envio`).
 * - `whatsapp_funcionario`: solo lectura/simulación; `confirmar_accion`
 *   deshabilitada en código.
 * - `denegado`: falla cerrado (cero herramientas) cuando falta autenticación
 *   y no hay ejecución programada.
 */

export type AlcanceSesion =
  | "interno"
  | "whatsapp_publico"
  | "whatsapp_funcionario"
  | "denegado";

export type NombreHerramientaAgente =
  | "leer_tablero"
  | "leer_alertas"
  | "leer_pendientes"
  | "leer_proveedores"
  | "leer_acciones"
  | "simular_accion"
  | "confirmar_accion";

export interface AuthActualMinima {
  readonly authenticator?: string;
  readonly principalType?: string;
  readonly attributes?: Readonly<Record<string, unknown>>;
}

export function resolverAlcanceSesion(
  authCurrent: AuthActualMinima | null | undefined,
  schedule?: unknown,
): AlcanceSesion {
  const attrs = authCurrent?.attributes;
  if (attrs?.channel === "whatsapp") {
    if (attrs.waScope === "funcionario") {
      return "whatsapp_funcionario";
    }
    return "whatsapp_publico";
  }

  if (schedule !== undefined) {
    return "interno";
  }

  if (
    typeof authCurrent?.authenticator === "string" &&
    authCurrent.authenticator.trim() !== ""
  ) {
    return "interno";
  }

  // Falla cerrado ante sesión sin autenticador ni contexto programado.
  return "denegado";
}

export function resolverRolEnSesion(
  authCurrent: AuthActualMinima | null | undefined,
): string {
  const rol = authCurrent?.attributes?.waRol;
  return typeof rol === "string" && rol.trim() !== "" ? rol.trim() : "publico";
}

export function herramientaPermitidaParaAlcance(
  herramienta: NombreHerramientaAgente,
  alcance: AlcanceSesion,
): boolean {
  if (alcance === "denegado" || alcance === "whatsapp_publico") {
    return false;
  }
  if (alcance === "whatsapp_funcionario") {
    return herramienta !== "confirmar_accion";
  }
  return true;
}

export function construirAuthWhatsApp(params: {
  destinatarioHash: string;
  alcance: "publico" | "funcionario";
  rol: string;
}) {
  return {
    authenticator: "whatsapp-kapso",
    principalId: params.destinatarioHash.toLowerCase(),
    principalType: params.alcance === "funcionario" ? "official" : "public",
    attributes: {
      channel: "whatsapp",
      waScope: params.alcance,
      waRol: params.rol,
      recipientHash: params.destinatarioHash.toLowerCase(),
    },
  } as const;
}
