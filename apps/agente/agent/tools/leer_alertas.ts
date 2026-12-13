import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";
import { enlaceMesa } from "../lib/enlaces";
import { estadoAgente } from "../lib/estado";
import { limpiarAlertasParaConversacion } from "../lib/etiquetas-alertas";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";
import type { SnapshotAlertas } from "../lib/simulacion";

const herramienta = defineTool({
  description:
    "Consulta las alertas operativas vigentes del espacio de trabajo (GET /api/lecturas/alertas) filtrables por nivel (`aviso`, `revision`, `bloqueo`). Excluye automáticamente las trazas del propio agente (`AGENTE_MENSAJE` y `AGENTE_NOTA`) y devuelve cada regla con su etiqueta legible en español.",
  inputSchema: z.object({
    nivel: z
      .enum(["aviso", "revision", "bloqueo"])
      .optional()
      .describe("Filtro opcional por nivel de alerta."),
  }),
  async execute(input) {
    const respuesta = await leerLectura<SnapshotAlertas>(
      "/api/lecturas/alertas",
      { nivel: input.nivel },
    );
    const enlace = enlaceMesa("alertas");
    if (respuesta.ok && respuesta.datos) {
      const snapshot = respuesta.datos;
      estadoAgente.update((actual) => ({
        ...actual,
        ultimasAlertas: snapshot,
      }));
      return {
        ok: true as const,
        status: respuesta.status,
        datos: limpiarAlertasParaConversacion(snapshot),
        enlaceMesa: enlace,
      };
    }
    return {
      ...respuesta,
      enlaceMesa: enlace,
    };
  },
});

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "leer_alertas",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? herramienta
    : null,
);
