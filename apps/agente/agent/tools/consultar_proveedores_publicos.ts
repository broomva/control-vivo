import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";

const herramienta = defineTool({
  description:
    "Consulta proveedores en los datos públicos reales (GET /api/agente/datos?seccion=proveedores): contratos y valor acumulado en SECOP más proveedores de la plataforma cuando hay espacio operativo. Todos los nombres pasan por partePublica y nunca se devuelven documentos.",
  inputSchema: z.object({
    consulta: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .optional()
      .describe("Texto parcial del nombre del proveedor a buscar."),
    limite: z
      .number()
      .int()
      .min(1)
      .max(15)
      .optional()
      .describe("Máximo de resultados (1 a 15, por defecto 8)."),
  }),
  async execute(input) {
    return leerLectura("/api/agente/datos", {
      seccion: "proveedores",
      consulta: input.consulta,
      limite: input.limite !== undefined ? String(input.limite) : undefined,
    });
  },
});

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "consultar_proveedores_publicos",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? herramienta
    : null,
);
