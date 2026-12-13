import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";

const herramienta = defineTool({
  description:
    "Consulta las señales reales de reglas de Control Vivo aplicadas a registros públicos de SECOP y RUES (`reglas.json`, GET /api/agente/datos?seccion=reglas): conteos evaluados/marcados y hechos verificables. Comunica cada señal estrictamente como un hecho objetivo, jamás como acusación.",
  inputSchema: z.object({}),
  async execute() {
    return leerLectura("/api/agente/datos", { seccion: "reglas" });
  },
});

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "consultar_reglas_publicas",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? herramienta
    : null,
);
