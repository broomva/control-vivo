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
      "Consulta contratos reales publicados en SECOP del corte del sismo (GET /api/agente/datos?seccion=contratos), filtrables por id de contrato, municipio/departamento (incluye nombres compuestos como «Calima El Darién»), entidad, proveedor o modalidad. Devuelve valorCop, facturadoCop, pagadoCop, nombres saneados por partePublica (sin NIT ni cédulas) y enlaces cerrados.",
    inputSchema: z.object({
      id: z
        .string()
        .trim()
        .min(3)
        .max(60)
        .optional()
        .describe(
          "Identificador exacto de un contrato SECOP (ej. CO1.PCCNTR.9826578).",
        ),
      municipio: z
        .string()
        .trim()
        .min(2)
        .max(80)
        .optional()
        .describe(
          "Nombre de municipio (ej. Calima El Darién), departamento o código DIVIPOLA.",
        ),
      entidad: z
        .string()
        .trim()
        .min(2)
        .max(100)
        .optional()
        .describe("Subcadena del nombre de la entidad contratante."),
      proveedor: z
        .string()
        .trim()
        .min(2)
        .max(80)
        .optional()
        .describe("Subcadena del nombre del proveedor."),
      modalidad: z
        .string()
        .trim()
        .min(2)
        .max(80)
        .optional()
        .describe("Modalidad de contratación (ej. directa, mínima cuantía)."),
      limite: z
        .number()
        .int()
        .min(1)
        .max(15)
        .optional()
        .describe("Máximo de contratos a listar (1 a 15, por defecto 8)."),
    }),
    async execute(input) {
      const resp = await leerLectura("/api/agente/datos", {
        seccion: "contratos",
        id: input.id,
        municipio: input.municipio,
        entidad: input.entidad,
        proveedor: input.proveedor,
        modalidad: input.modalidad,
        limite: input.limite !== undefined ? String(input.limite) : undefined,
      });
      registrarResultadoHerramienta(turnoId, resp);
      return resp;
    },
  });
}

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "consultar_contratos_publicos",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? crearHerramienta(resolverTurnoIdEnSesion(ctx.session.auth.current))
    : null,
);
