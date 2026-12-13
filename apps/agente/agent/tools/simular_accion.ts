import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { estadoAgente } from "../lib/estado";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";
import { ejecutarSimulacion } from "../lib/simulacion";

const herramienta = defineTool({
  description:
    "Ejecuta una acción de Control Vivo en modo 'simulate' (POST /api/actions/:actionId). Consulta primero `leer_acciones` para descubrir los identificadores y esquemas permitidos para tu rol. Si el kernel responde 'permitido' o 'revision', devuelve una `llaveConfirmacion` única generada en código y ligada exactamente a ese payload para pasarla a `confirmar_accion`.",
  inputSchema: z.object({
    actionId: z
      .string()
      .trim()
      .min(1)
      .describe(
        "Identificador de una acción descubierta vía `leer_acciones` (por ejemplo `agente.nota` o `sistema.ping`).",
      ),
    payload: z
      .record(z.string(), z.unknown())
      .describe(
        "Carga JSON conforme al esquema devuelto por `leer_acciones`. Los montos en COP van como texto de dígitos enteros.",
      ),
  }),
  async execute(input, ctx) {
    return ejecutarSimulacion({
      actionId: input.actionId,
      payload: input.payload,
      estado: estadoAgente.get(),
      actualizarEstado: (fn) => estadoAgente.update(fn),
      schedule: ctx.session.schedule,
    });
  },
});

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "simular_accion",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? herramienta
    : null,
);
