import type { Alerta } from "@control-vivo/ontology";
import type { SalidaHandler } from "../../ejecutor";

export function bloquear(
  codigo: string,
  mensaje: string,
  datos: Record<string, unknown> = {},
): SalidaHandler {
  return {
    decision: "bloqueado",
    alertas: [{ nivel: "bloqueo", codigo, mensaje, datos }],
    datos,
  };
}

export function registrar(
  datos: Record<string, unknown>,
  alertas: Alerta[] = [],
): SalidaHandler {
  return {
    decision: alertas.some((alerta) => alerta.nivel === "revision")
      ? "revision"
      : "permitido",
    alertas,
    datos,
  };
}
