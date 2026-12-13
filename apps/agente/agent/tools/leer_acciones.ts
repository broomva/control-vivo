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
      "Descubre en tiempo de ejecución las acciones registradas en Control Vivo que el rol del agente puede ejecutar (GET /api/lecturas/acciones), junto con el esquema JSON de entrada de cada una. Consúltala antes de construir payloads para simular_accion.",
    inputSchema: z.object({}),
    async execute() {
      const resp = await leerLectura("/api/lecturas/acciones");
      registrarResultadoHerramienta(turnoId, resp);
      return resp;
    },
  });
}

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "leer_acciones",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? crearHerramienta(resolverTurnoIdEnSesion(ctx.session.auth.current))
    : null,
);
