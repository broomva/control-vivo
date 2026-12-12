import { z } from "zod";
import { definirAccion } from "./contrato";

/** Código estable de la alerta tipo aviso generada por agente.nota. */
export const CODIGO_ALERTA_NOTA_AGENTE = "AGENTE_NOTA";

/**
 * Nota de control del agente siempre activo. Solo `service_agent` puede
 * escribirla; deja un evento encadenado en la espina y una alerta `aviso`
 * con el resumen (excluida de la detección de cambios de la siguiente ronda).
 */
export const agenteNota = definirAccion({
  id: "agente.nota",
  titulo: "Registrar nota del agente",
  descripcion:
    "Registra una ronda de control o hallazgo del agente siempre activo en la espina auditable.",
  pieza: 6,
  roles: ["service_agent"],
  entrada: z
    .object({
      resumen: z.string().trim().min(1).max(600),
      referencias: z
        .array(z.string().trim().min(1).max(160))
        .max(20)
        .default([]),
    })
    .strict(),
});

export const ACCIONES_AGENTE = [agenteNota];
