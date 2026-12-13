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
      "Consulta el resumen público real de Control Vivo (GET /api/agente/datos?seccion=resumen): totales del corte público SECOP (contratos, valor contratado, pagado, facturado, entidades, municipios, advertencias), resumen público del espacio operativo si aplica y enlaces cerrados.",
    inputSchema: z.object({}),
    async execute() {
      const resp = await leerLectura("/api/agente/datos", {
        seccion: "resumen",
      });
      registrarResultadoHerramienta(turnoId, resp);
      return resp;
    },
  });
}

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "consultar_resumen_publico",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? crearHerramienta(resolverTurnoIdEnSesion(ctx.session.auth.current))
    : null,
);
