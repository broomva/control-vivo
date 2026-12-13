import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";
import { enlaceMesa } from "../lib/enlaces";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
  resolverTurnoIdEnSesion,
} from "../lib/permisos-sesion";
import { registrarResultadoHerramienta } from "../lib/turno-herramientas";

function crearHerramienta(turnoId?: string) {
  return defineTool({
    description:
      "Consulta los proveedores inscritos en Control Vivo (GET /api/lecturas/proveedores), incluyendo estado de validación simulada (RUES), tope máximo y monto comprometido. Los nombres pasan por privacidad canónica sin devolver números de documento.",
    inputSchema: z.object({
      estado: z
        .enum(["precalificado", "nuevo_en_revision", "rechazado"])
        .optional()
        .describe("Filtro opcional por estado de validación del proveedor."),
    }),
    async execute(input) {
      const respuesta = await leerLectura("/api/lecturas/proveedores", {
        estado: input.estado,
      });
      const salida = {
        ...respuesta,
        enlaceMesa: enlaceMesa("atlas"),
      };
      registrarResultadoHerramienta(turnoId, salida);
      return salida;
    },
  });
}

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "leer_proveedores",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? crearHerramienta(resolverTurnoIdEnSesion(ctx.session.auth.current))
    : null,
);
