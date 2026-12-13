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
      "Consulta el detalle territorial real por municipio y departamento (GET /api/agente/datos?seccion=municipios): contratos, monto contratado, pagado, entidades, proveedores y contexto de afectación cuando esté disponible.",
    inputSchema: z.object({
      consulta: z
        .string()
        .trim()
        .min(2)
        .max(80)
        .optional()
        .describe("Nombre del municipio o departamento."),
      divipola: z
        .string()
        .trim()
        .regex(/^\d{5}$/)
        .optional()
        .describe("Código DIVIPOLA exacto de 5 dígitos."),
      limite: z
        .number()
        .int()
        .min(1)
        .max(15)
        .optional()
        .describe("Máximo de municipios (1 a 15, por defecto 8)."),
    }),
    async execute(input) {
      const resp = await leerLectura("/api/agente/datos", {
        seccion: "municipios",
        consulta: input.consulta,
        divipola: input.divipola,
        limite: input.limite !== undefined ? String(input.limite) : undefined,
      });
      registrarResultadoHerramienta(turnoId, resp);
      return resp;
    },
  });
}

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "consultar_municipios_publicos",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? crearHerramienta(resolverTurnoIdEnSesion(ctx.session.auth.current))
    : null,
);
