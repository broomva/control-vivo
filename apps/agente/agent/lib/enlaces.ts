import { urlBaseControlVivo } from "./cliente";

export type VistaMesa = "inicio" | "alertas" | "acciones" | "atlas" | "espina";

const RUTAS_MESA: Record<VistaMesa, string> = {
  inicio: "/mesa",
  alertas: "/mesa/alertas",
  acciones: "/mesa/acciones",
  atlas: "/mesa/atlas",
  espina: "/mesa/espina",
};

/**
 * Enlace de referencia hacia la Mesa de Control para herramientas internas y
 * rondas programadas. En WhatsApp el agente NO construye ningún enlace: todo
 * enlace y texto sale del servidor (`POST /api/agente/envio` / `responderAgente`).
 */
export function enlaceMesa(
  vista: VistaMesa = "inicio",
  env: Record<string, string | undefined> = process.env,
): string {
  return `${urlBaseControlVivo(env)}${RUTAS_MESA[vista]}`;
}
