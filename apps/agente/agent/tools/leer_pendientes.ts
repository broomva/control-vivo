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
      "Consulta pendientes operativos (GET /api/lecturas/pendientes): asignaciones abiertas (apartada o contratada) con saldo por pagar y facturas en estado registrada o en_revision. Los nombres pasan por privacidad canónica sin números de documento; el detalle completo está en la Mesa con sesión.",
    inputSchema: z.object({}),
    async execute() {
      const respuesta = await leerLectura("/api/lecturas/pendientes");
      const salida = {
        ...respuesta,
        enlaceMesa: enlaceMesa("acciones"),
      };
      registrarResultadoHerramienta(turnoId, salida);
      return salida;
    },
  });
}

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "leer_pendientes",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? crearHerramienta(resolverTurnoIdEnSesion(ctx.session.auth.current))
    : null,
);
