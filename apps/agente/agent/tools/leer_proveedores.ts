import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";

const herramienta = defineTool({
  description:
    "Consulta los proveedores inscritos en Control Vivo (GET /api/lecturas/proveedores), incluyendo estado de validación simulada (RUES), tope máximo y monto comprometido. Acepta filtro opcional por NIT o estado.",
  inputSchema: z.object({
    nit: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("NIT exacto del proveedor a consultar."),
    estado: z
      .enum(["precalificado", "nuevo_en_revision", "rechazado"])
      .optional()
      .describe("Filtro opcional por estado de validación del proveedor."),
  }),
  async execute(input) {
    return leerLectura("/api/lecturas/proveedores", {
      nit: input.nit,
      estado: input.estado,
    });
  },
});

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "leer_proveedores",
    resolverAlcanceSesion(ctx.session.auth.current),
  )
    ? herramienta
    : null,
);
