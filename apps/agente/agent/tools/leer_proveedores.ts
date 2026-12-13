import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";
import { enlaceMesa } from "../lib/enlaces";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";
import { registrarVistaEnTurno } from "../lib/registro-enlaces-turno";

function crearHerramienta(principalId?: string) {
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
      if (respuesta.ok) {
        registrarVistaEnTurno(principalId, { kind: "mesa_atlas", key: null });
      }
      return {
        ...respuesta,
        enlaceMesa: enlaceMesa("atlas"),
      };
    },
  });
}

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "leer_proveedores",
    resolverAlcanceSesion(ctx.session.auth.current),
  )
    ? crearHerramienta(ctx.session.auth.current?.principalId)
    : null,
);
