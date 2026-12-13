/**
 * Cómo se presenta un ResultadoAccion. Puro, para probarlo.
 *
 *   rechazada → el ejecutor no corrió la regla (entrada inválida, rol no
 *               autorizado, acción sin implementar…). No es una decisión.
 *   decidida  → la regla corrió: permitido, revisión o bloqueado.
 *
 * "Registrada" solo cuando hay evento en la espina.
 */
import type { ResultadoAccion } from "@control-vivo/ontology";

export type Presentacion =
  | {
      estado: "rechazada";
      titulo: string;
      codigo: string;
      mensaje: string;
      detalle: string;
    }
  | {
      estado: "decidida";
      detalle: string;
      bloqueo: string | null;
    };

const TITULOS: Record<string, string> = {
  ENTRADA_INVALIDA: "Datos inválidos: la acción no se ejecutó",
  ROL_NO_AUTORIZADO: "Tu rol no puede ejecutar esta acción",
  ACCION_SIN_IMPLEMENTAR: "Acción aún sin implementar",
  ACCION_DESCONOCIDA: "La acción no existe",
  WORKSPACE_DESCONOCIDO: "El espacio de trabajo no existe",
  IDEMPOTENCIA_EN_CONFLICTO: "Llave de idempotencia en conflicto",
};

function detalleModo(r: ResultadoAccion): string {
  const partes = [r.actionId];
  if (r.mode === "simulate") {
    partes.push("simulación: nada se guardó");
  } else if (r.eventoId) {
    partes.push("registrada en la espina");
  } else {
    partes.push("no se registró");
  }
  if (r.repetido) {
    partes.push("repetida (misma llave, mismo resultado)");
  }
  return partes.join(" · ");
}

export function presentarResultado(r: ResultadoAccion): Presentacion {
  if (r.error) {
    return {
      estado: "rechazada",
      titulo: TITULOS[r.error.codigo] ?? "La acción no se ejecutó",
      codigo: r.error.codigo,
      mensaje: r.error.mensaje,
      detalle: detalleModo(r),
    };
  }
  return {
    estado: "decidida",
    detalle: detalleModo(r),
    bloqueo:
      r.decision !== "bloqueado"
        ? null
        : r.eventoId
          ? "La regla detuvo esta operación antes de mover el dinero. El intento quedó registrado en la espina."
          : "La regla detuvo esta operación antes de mover el dinero.",
  };
}
