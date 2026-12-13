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
      "Consulta las señales reales de reglas de Control Vivo aplicadas a registros públicos de SECOP y RUES (`reglas.json`, GET /api/agente/datos?seccion=reglas): conteos evaluados/marcados y hechos verificables. Comunica cada señal estrictamente como un hecho objetivo, jamás como acusación.",
    inputSchema: z.object({}),
    async execute() {
      const resp = await leerLectura("/api/agente/datos", {
        seccion: "reglas",
      });
      registrarResultadoHerramienta(turnoId, resp);
      return resp;
    },
  });
}

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "consultar_reglas_publicas",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? crearHerramienta(resolverTurnoIdEnSesion(ctx.session.auth.current))
    : null,
);
