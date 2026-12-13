import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";

const herramienta = defineTool({
  description:
    "Descubre en tiempo de ejecución las acciones registradas en Control Vivo que el rol del agente puede ejecutar (GET /api/lecturas/acciones), junto con el esquema JSON de entrada de cada una. Consúltala antes de construir payloads para simular_accion.",
  inputSchema: z.object({}),
  async execute() {
    return leerLectura("/api/lecturas/acciones");
  },
});

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "leer_acciones",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? herramienta
    : null,
);
