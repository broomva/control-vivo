/**
 * Control de acceso por sesión aplicado en código (nunca solo en instrucciones).
 *
 * - `whatsapp_publico`: únicamente `leer_atlas_publico` (cero herramientas del
 *   espacio de trabajo).
 * - `whatsapp_funcionario`: herramientas de lectura y simulación del espacio de
 *   trabajo + Atlas público; `confirmar_accion` queda deshabilitada en código
 *   en WhatsApp.
 * - `interno` (canal `eve` y rondas programadas): todas las herramientas.
 */

export type AlcanceSesion =
  | "interno"
  | "whatsapp_publico"
  | "whatsapp_funcionario";

export type NombreHerramientaAgente =
  | "leer_atlas_publico"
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
): AlcanceSesion {
  const attrs = authCurrent?.attributes;
  if (attrs?.channel === "whatsapp") {
    if (attrs.waScope === "funcionario") {
      return "whatsapp_funcionario";
    }
    return "whatsapp_publico";
  }
  return "interno";
}

export function resolverRolEnSesion(
  authCurrent: AuthActualMinima | null | undefined,
): string {
  const rol = authCurrent?.attributes?.waRol;
  return typeof rol === "string" && rol.trim() !== "" ? rol.trim() : "publico";
}

/** Identificador único del turno activo (`TurnoAgente`), aislado por turno. */
export function resolverTurnoIdEnSesion(
  authCurrent: AuthActualMinima | null | undefined,
): string | undefined {
  const turnoId = authCurrent?.attributes?.turnoId;
  return typeof turnoId === "string" && turnoId.trim() !== ""
    ? turnoId.trim()
    : undefined;
}

export function herramientaPermitidaParaAlcance(
  herramienta: NombreHerramientaAgente,
  alcance: AlcanceSesion,
): boolean {
  if (alcance === "whatsapp_publico") {
    return herramienta === "leer_atlas_publico";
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
  turnoId?: string;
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
      ...(params.turnoId ? { turnoId: params.turnoId } : {}),
    },
  } as const;
}
