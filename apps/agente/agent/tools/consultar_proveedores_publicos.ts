import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
  resolverTurnoIdEnSesion,
} from "../lib/permisos-sesion";
import { registrarResultadoHerramienta } from "../lib/turno-herramientas";

function crearHerramienta(turnoId?: string) {
  return defineTool({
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
      const resp = await leerLectura("/api/agente/datos", {
        seccion: "proveedores",
        consulta: input.consulta,
        limite: input.limite !== undefined ? String(input.limite) : undefined,
      });
      registrarResultadoHerramienta(turnoId, resp);
      return resp;
    },
  });
}

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "consultar_proveedores_publicos",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? crearHerramienta(resolverTurnoIdEnSesion(ctx.session.auth.current))
    : null,
);
