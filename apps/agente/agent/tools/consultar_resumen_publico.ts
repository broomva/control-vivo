import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";

const herramienta = defineTool({
  description:
    "Consulta el resumen público real de Control Vivo (GET /api/agente/datos?seccion=resumen): totales del corte público SECOP (contratos, valor contratado, pagado, facturado, entidades, municipios, advertencias), resumen público del espacio operativo si aplica y enlaces cerrados.",
  inputSchema: z.object({}),
  async execute() {
    return leerLectura("/api/agente/datos", { seccion: "resumen" });
  },
});

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "consultar_resumen_publico",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? herramienta
    : null,
);
