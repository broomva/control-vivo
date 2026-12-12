import { z } from "zod";
import { definirAccion } from "./contrato";

/**
 * Nota de control del agente siempre activo. Deja un evento auditable y
 * encadenado en la espina sin mover dinero ni crear alertas redundantes.
 */
export const agenteNota = definirAccion({
  id: "agente.nota",
  titulo: "Registrar nota del agente",
  descripcion:
    "Registra una ronda de control, hallazgo o extracción documental del agente siempre activo en la espina auditable.",
  pieza: 6,
  roles: ["service_agent", "coordinador", "auditor"],
  entrada: z.object({
    origen: z.enum(["ronda_programada", "documento", "consulta"]),
    resumen: z.string().trim().min(1).max(1000),
    alertasRevisadas: z.number().int().min(0).default(0),
    referencia: z.string().trim().min(1).max(200).optional(),
  }),
});

export const ACCIONES_AGENTE = [agenteNota];
