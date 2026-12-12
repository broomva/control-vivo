import { createHash } from "node:crypto";
import { defineState } from "eve/context";

export interface SimulacionRegistrada {
  huella: string;
  actionId: string;
  ok: boolean;
  status: number;
  decision: string;
  alertas: unknown[];
  error?: {
    codigo: string;
    mensaje: string;
  };
  simuladoEn: string;
}

/**
 * Estado durable por sesión: recuerda qué pares `(actionId, payload)` ya
 * pasaron por `simular_accion` y si el kernel los permitió o los bloqueó.
 */
export const simulaciones = defineState<Record<string, SimulacionRegistrada>>(
  "control-vivo.simulaciones",
  () => ({}),
);

/** JSON con llaves ordenadas para que la huella no dependa del orden. */
export function jsonCanonico(valor: unknown): string {
  if (valor === null || typeof valor !== "object") {
    return JSON.stringify(valor ?? null);
  }
  if (Array.isArray(valor)) {
    return `[${valor.map(jsonCanonico).join(",")}]`;
  }
  const objeto = valor as Record<string, unknown>;
  const pares = Object.keys(objeto)
    .filter((llave) => objeto[llave] !== undefined)
    .sort()
    .map((llave) => `${JSON.stringify(llave)}:${jsonCanonico(objeto[llave])}`);
  return `{${pares.join(",")}}`;
}

export function huellaAccion(
  actionId: string,
  payload: Record<string, unknown>,
): string {
  return createHash("sha256")
    .update(jsonCanonico({ actionId, payload }))
    .digest("hex");
}

export type ResultadoValidacionConfirmacion =
  | { permitido: true; simulacion: SimulacionRegistrada }
  | {
      permitido: false;
      codigo: "SIMULACION_REQUERIDA" | "SIMULACION_BLOQUEADA";
      mensaje: string;
      simulacion?: SimulacionRegistrada;
    };

/**
 * Invariante en código: ninguna acción pasa a `commit` sin una simulación
 * previa y no bloqueada del mismo `(actionId, payload)` en la sesión.
 */
export function validarConfirmacion(
  registro: Record<string, SimulacionRegistrada>,
  actionId: string,
  payload: Record<string, unknown>,
): ResultadoValidacionConfirmacion {
  const huella = huellaAccion(actionId, payload);
  const previa = registro[huella];
  if (!previa) {
    return {
      permitido: false,
      codigo: "SIMULACION_REQUERIDA",
      mensaje: `Debes ejecutar simular_accion para "${actionId}" con exactamente el mismo payload antes de confirmar.`,
    };
  }
  if (!previa.ok || previa.decision === "bloqueado") {
    return {
      permitido: false,
      codigo: "SIMULACION_BLOQUEADA",
      mensaje: `La simulación previa de "${actionId}" fue bloqueada o rechazada por el kernel (${previa.error?.codigo ?? previa.decision}). Corrige la solicitud o escala a una persona autorizada.`,
      simulacion: previa,
    };
  }
  return { permitido: true, simulacion: previa };
}
