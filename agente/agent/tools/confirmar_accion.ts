import { defineTool } from "eve/tools";
import { z } from "zod";
import { invocarAccion } from "../lib/cliente";
import { simulaciones, validarConfirmacion } from "../lib/simulacion";

const entradaConfirmacion = z.object({
  actionId: z
    .string()
    .trim()
    .min(1)
    .describe("Identificador de la acción previamente simulada."),
  payload: z
    .record(z.string(), z.unknown())
    .describe(
      "Carga JSON exactamente igual a la enviada a simular_accion en esta sesión.",
    ),
  idempotencyKey: z
    .string()
    .trim()
    .min(8)
    .max(120)
    .describe(
      "Llave de idempotencia única y estable para confirmar la acción sin duplicarla.",
    ),
});

export default defineTool({
  description:
    "Confirma una acción en Control Vivo en modo 'commit' (POST /api/actions/:actionId). Requiere haber corrido simular_accion con exactamente el mismo actionId y payload sin bloqueo, y requiere aprobación explícita en sesiones interactivas (las rondas programadas solo pueden confirmar 'agente.nota').",
  inputSchema: entradaConfirmacion,
  approval: {
    request(ctx) {
      if (ctx.session.schedule !== undefined) {
        if (ctx.toolInput?.actionId === "agente.nota") {
          return "approved";
        }
        return {
          type: "denied",
          reason:
            "Una ronda programada solo puede confirmar agente.nota; cualquier otra acción requiere aprobación humana interactiva.",
        };
      }
      return "user-approval";
    },
    prompt({ input }) {
      return [
        `Confirmar acción en Control Vivo (mode: commit)`,
        `Acción: ${input.actionId}`,
        `Rol del agente: service_agent`,
        `Llave de idempotencia: ${input.idempotencyKey}`,
        `Carga: ${JSON.stringify(input.payload)}`,
      ].join("\n");
    },
  },
  async execute(input) {
    const validacion = validarConfirmacion(
      simulaciones.get(),
      input.actionId,
      input.payload,
    );
    if (!validacion.permitido) {
      return {
        ok: false,
        status: 0,
        confirmado: false,
        error: {
          codigo: validacion.codigo,
          mensaje: validacion.mensaje,
        },
        ...(validacion.simulacion
          ? { simulacionPrevia: validacion.simulacion }
          : {}),
      };
    }

    const respuesta = await invocarAccion({
      actionId: input.actionId,
      payload: input.payload,
      mode: "commit",
      idempotencyKey: input.idempotencyKey,
    });

    const cuerpo = respuesta.datos as Record<string, unknown> | null;
    const confirmado = respuesta.ok && cuerpo !== null && cuerpo.ok === true;

    return {
      ok: confirmado,
      status: respuesta.status,
      confirmado,
      resultado: cuerpo,
      ...(respuesta.error ? { error: respuesta.error } : {}),
    };
  },
});
