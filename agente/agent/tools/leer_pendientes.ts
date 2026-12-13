import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";

const herramienta = defineTool({
  description:
    "Consulta pendientes operativos (GET /api/lecturas/pendientes): asignaciones abiertas (apartada o contratada) con saldo por pagar, y facturas en estado registrada o en_revision.",
  inputSchema: z.object({}),
  async execute() {
    return leerLectura("/api/lecturas/pendientes");
  },
});

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "leer_pendientes",
    resolverAlcanceSesion(ctx.session.auth.current),
  )
    ? herramienta
    : null,
);
