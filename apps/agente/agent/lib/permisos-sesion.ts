/**
 * Control de acceso por sesión aplicado en código (fail-closed, nunca desde
 * texto del usuario ni argumentos del modelo).
 *
 * - `whatsapp_publico`: lecturas públicas y búsqueda web
 *   (`consultar_resumen_publico`, `consultar_contratos_publicos`,
 *   `consultar_proveedores_publicos`, `consultar_municipios_publicos`,
 *   `consultar_reglas_publicas`, `buscar_en_la_web`). Cero herramientas del espacio de trabajo.
 * - `whatsapp_funcionario`: herramientas públicas + herramientas de lectura y
 *   simulación del espacio de trabajo (`leer_tablero`, `leer_alertas`,
 *   `leer_pendientes`, `leer_proveedores`, `leer_acciones`, `simular_accion`).
 *   `confirmar_accion` queda deshabilitada en código en WhatsApp.
 * - `interno`: rondas programadas (`schedule !== undefined`) o sesiones
 *   internas autenticadas de `eve`: todas las herramientas.
 * - `denegado`: falla cerrado (cero herramientas, cero pasos) sin autenticador
 *   válido ni ejecución programada.
 */

export type AlcanceSesion =
  | "interno"
  | "whatsapp_publico"
  | "whatsapp_funcionario"
  | "denegado";

export const HERRAMIENTAS_PUBLICAS = [
  "buscar_en_la_web",
  "consultar_resumen_publico",
  "consultar_contratos_publicos",
  "consultar_proveedores_publicos",
  "consultar_municipios_publicos",
  "consultar_reglas_publicas",
] as const;

export const HERRAMIENTAS_FUNCIONARIO = [
  "leer_tablero",
  "leer_alertas",
  "priorizar_alertas",
  "preparar_caso",
  "leer_pendientes",
  "leer_proveedores",
  "leer_verificaciones",
  "verificar_proveedor",
  "leer_acciones",
  "simular_accion",
] as const;

export type NombreHerramientaAgente =
  | (typeof HERRAMIENTAS_PUBLICAS)[number]
  | (typeof HERRAMIENTAS_FUNCIONARIO)[number]
  | "confirmar_accion";

const SET_PUBLICAS = new Set<string>(HERRAMIENTAS_PUBLICAS);

export interface AuthActualMinima {
  readonly authenticator?: string;
  readonly principalType?: string;
  readonly principalId?: string;
  readonly attributes?: Readonly<Record<string, unknown>>;
}

export function resolverAlcanceSesion(
  authCurrent: AuthActualMinima | null | undefined,
  schedule?: unknown,
): AlcanceSesion {
  const attrs = authCurrent?.attributes;
  if (attrs?.channel === "whatsapp") {
    if (
      authCurrent?.authenticator !== "kapso-whatsapp" &&
      authCurrent?.authenticator !== "whatsapp-kapso"
    ) {
      return "denegado";
    }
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

export function resolverWorkspaceIdEnSesion(
  authCurrent: AuthActualMinima | null | undefined,
): string | undefined {
  const ws = authCurrent?.attributes?.workspaceId;
  return typeof ws === "string" && ws.trim() !== "" ? ws.trim() : undefined;
}

export function herramientaPermitidaParaAlcance(
  herramienta: NombreHerramientaAgente,
  alcance: AlcanceSesion,
  ronda = false,
): boolean {
  if (alcance === "denegado" || (ronda && herramienta === "buscar_en_la_web")) {
    return false;
  }
  if (alcance === "whatsapp_publico") {
    return SET_PUBLICAS.has(herramienta);
  }
  if (
    herramienta === "verificar_proveedor" ||
    herramienta === "leer_verificaciones"
  ) {
    return (
      alcance === "whatsapp_funcionario" || (alcance === "interno" && ronda)
    );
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
  workspaceId: string;
}) {
  const hash = params.destinatarioHash.toLowerCase();
  return {
    principalType: "user",
    authenticator: "kapso-whatsapp",
    principalId: hash,
    attributes: {
      channel: "whatsapp",
      waScope: params.alcance,
      waRol: params.rol,
      workspaceId: params.workspaceId,
      recipientHash: hash,
    },
  } as const;
}

/**
 * Clave de sesión por hash, alcance, rol y, para funcionarios, espacio:
 * si un teléfono se retira de `CONTROL_VIVO_WA_FUNCIONARIOS` (degradación a
 * `publico`), jamás reanuda su sesión anterior de funcionario ni ve su historial.
 */
export function construirClaveSesionWhatsApp(params: {
  destinatarioHash: string;
  alcance: "publico" | "funcionario";
  rol: string;
  workspaceId?: string;
}): string {
  const espacio =
    params.alcance === "funcionario" ? `:${params.workspaceId}` : "";
  return `${params.destinatarioHash.toLowerCase()}:${params.alcance}:${params.rol.trim().toLowerCase()}${espacio}`;
}
