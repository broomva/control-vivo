import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { estadoAgente } from "../lib/estado";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";
import {
  ejecutarConfirmacion,
  evaluarAprobacionConfirmacion,
} from "../lib/simulacion";

const entradaConfirmacion = z.object({
  actionId: z
    .string()
    .trim()
    .min(1)
    .describe("Identificador de la acción previamente simulada."),
  payload: z
    .record(z.string(), z.unknown())
    .describe(
      "Carga JSON exactamente igual a `payloadEfectivo` devuelto por `simular_accion`.",
    ),
  llaveConfirmacion: z
    .string()
    .trim()
    .min(8)
    .max(120)
    .describe(
      "Llave única generada por `simular_accion` (de un solo uso; solo admite reintento del mismo payload ante fallo transitorio).",
    ),
});

export const herramientaConfirmarAccion = defineTool({
  description:
    "Confirma en modo 'commit' (POST /api/actions/:actionId) una acción previamente simulada con veredicto 'permitido' o 'revision'. Exige aprobación humana en sesiones interactivas y consume la `llaveConfirmacion` al confirmarse. En rondas programadas solo permite una `agente.nota` por ocurrencia.",
  inputSchema: entradaConfirmacion,
  approval: {
    request(ctx) {
      return evaluarAprobacionConfirmacion({
        schedule: ctx.session.schedule,
        toolInput: ctx.toolInput,
      });
    },
    prompt({ input }) {
      return [
        "Confirmar acción en Control Vivo (mode: commit)",
        `Acción: ${input.actionId}`,
        `Llave de confirmación: ${input.llaveConfirmacion}`,
        `Carga: ${JSON.stringify(input.payload)}`,
      ].join("\n");
    },
  },
  async execute(input, ctx) {
    return ejecutarConfirmacion({
      actionId: input.actionId,
      payload: input.payload,
      llaveConfirmacion: input.llaveConfirmacion,
      estado: estadoAgente.get(),
      actualizarEstado: (fn) => estadoAgente.update(fn),
      schedule: ctx.session.schedule,
    });
  },
});

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "confirmar_accion",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? herramientaConfirmarAccion
    : null,
);
