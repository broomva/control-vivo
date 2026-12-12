import { defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";

export default defineTool({
  description:
    "Consulta las alertas del espacio de trabajo (GET /api/lecturas/alertas). Por defecto devuelve solo alertas abiertas. Usa 'desde' (ISO-8601) o 'ultimosMinutos' para traer únicamente alertas nuevas desde la última ronda.",
  inputSchema: z.object({
    desde: z
      .string()
      .optional()
      .describe(
        "Marca temporal ISO-8601; solo devuelve alertas creadas después de este instante.",
      ),
    ultimosMinutos: z
      .number()
      .int()
      .min(1)
      .max(1440)
      .optional()
      .describe(
        "Alternativa a 'desde': filtra alertas creadas en los últimos N minutos.",
      ),
    estado: z
      .enum(["abierta", "resuelta", "todas"])
      .optional()
      .describe("Estado de las alertas a consultar. Por defecto: 'abierta'."),
    limite: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .describe("Cantidad máxima de alertas a devolver (1 a 200)."),
  }),
  async execute(input) {
    const desde =
      input.desde ??
      (input.ultimosMinutos !== undefined
        ? new Date(Date.now() - input.ultimosMinutos * 60_000).toISOString()
        : undefined);

    return leerLectura("/api/lecturas/alertas", {
      desde,
      estado: input.estado,
      limite: input.limite,
    });
  },
});
