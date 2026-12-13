import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";
import { enlaceMesa } from "../lib/enlaces";
import { estadoAgente } from "../lib/estado";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";
import {
  CODIGOS_EXCLUIDOS_RONDA,
  evaluarCambioRonda,
  type SnapshotAlertas,
} from "../lib/simulacion";

const herramienta = defineTool({
  description:
    "Consulta las alertas del espacio de trabajo (GET /api/lecturas/alertas) y el cursor de la última nota del agente (`ultimaNotaAgente`). Por defecto devuelve solo alertas operativas abiertas (excluyendo `AGENTE_NOTA` y `AGENTE_MENSAJE`) y, si ya se leyó el tablero, calcula si hubo cambios desde la última ronda.",
  inputSchema: z.object({
    desde: z
      .string()
      .optional()
      .describe(
        "Marca temporal ISO-8601 opcional para filtrar alertas creadas después de este instante.",
      ),
    estado: z
      .enum(["abierta", "resuelta", "todas"])
      .optional()
      .describe("Estado de las alertas a consultar. Por defecto: 'abierta'."),
    incluirNotasAgente: z
      .boolean()
      .optional()
      .describe(
        "Si es true incluye alertas AGENTE_NOTA y AGENTE_MENSAJE. Por defecto es false para no mezclarlas con cambios operativos.",
      ),
    limite: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .describe("Cantidad máxima de alertas a devolver (1 a 200)."),
  }),
  async execute(input) {
    const respuesta = await leerLectura<SnapshotAlertas>(
      "/api/lecturas/alertas",
      {
        desde: input.desde,
        estado: input.estado,
        excluirCodigo: input.incluirNotasAgente
          ? undefined
          : CODIGOS_EXCLUIDOS_RONDA.join(","),
        limite: input.limite,
      },
    );

    const enlace = enlaceMesa("alertas");
    if (respuesta.ok && respuesta.datos) {
      const snapshot = respuesta.datos;
      estadoAgente.update((actual) => ({
        ...actual,
        ultimasAlertas: snapshot,
      }));
      const tablero = estadoAgente.get().ultimoTablero;
      if (tablero) {
        return {
          ...respuesta,
          enlaceMesa: enlace,
          evaluacionRonda: evaluarCambioRonda(tablero, snapshot),
        };
      }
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
