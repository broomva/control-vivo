import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura, type OpcionesHttp } from "../lib/cliente";
import { enlaceMesa } from "../lib/enlaces";
import { estadoAgente } from "../lib/estado";
import {
  LIMITE_LECTURA_ALERTAS,
  limpiarAlertasParaConversacion,
} from "../lib/etiquetas-alertas";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";
import {
  CODIGOS_EXCLUIDOS_RONDA,
  type SnapshotAlertas,
} from "../lib/simulacion";

export async function consultarAlertasOperativas(
  input: { nivel?: "aviso" | "revision" | "bloqueo" },
  http: OpcionesHttp = {},
) {
  const respuesta = await leerLectura<SnapshotAlertas>(
    "/api/lecturas/alertas",
    {
      nivel: input.nivel,
      excluirCodigo: CODIGOS_EXCLUIDOS_RONDA.join(","),
      limite: LIMITE_LECTURA_ALERTAS,
    },
    http,
  );
  const enlace = enlaceMesa("alertas");
  if (respuesta.ok && respuesta.datos) {
    return {
      ok: true as const,
      status: respuesta.status,
      snapshot: respuesta.datos,
      datos: limpiarAlertasParaConversacion(respuesta.datos),
      enlaceMesa: enlace,
    };
  }
  return {
    ...respuesta,
    enlaceMesa: enlace,
  };
}

const herramienta = defineTool({
  description:
    "Consulta las alertas operativas abiertas del espacio de trabajo (GET /api/lecturas/alertas) filtrables por nivel (`aviso`, `revision`, `bloqueo`). Excluye en el servidor las trazas internas del agente (`AGENTE_NOTA` y `AGENTE_MENSAJE`) y pide hasta 200 filas. `totalAlertasOperativas` es el total real de alertas operativas abiertas; `alertasAbiertas` en `leer_tablero` incluye además las trazas internas del agente, así que puede ser mayor (explique esa diferencia si compara ambos números). Si `truncado` es `true`, `resumenPorReglaDeLasDevueltas` y `alertas` cubren solo las primeras `devueltas` alertas más recientes y el desglose es parcial: aclárelo siempre al responder.",
  inputSchema: z.object({
    nivel: z
      .enum(["aviso", "revision", "bloqueo"])
      .optional()
      .describe("Filtro opcional por nivel de alerta."),
  }),
  async execute(input) {
    const resultado = await consultarAlertasOperativas(input);
    if (resultado.ok) {
      const { snapshot, ...salida } = resultado;
      estadoAgente.update((actual) => ({
        ...actual,
        ultimasAlertas: snapshot,
      }));
      return salida;
    }
    return resultado;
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
