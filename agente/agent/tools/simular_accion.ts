import { defineTool } from "eve/tools";
import { z } from "zod";
import { invocarAccion } from "../lib/cliente";
import { huellaAccion, simulaciones } from "../lib/simulacion";

export default defineTool({
  description:
    "Ejecuta una acción de Control Vivo en modo 'simulate' (POST /api/actions/:actionId). Corre las mismas validaciones de rol, cupo dinámico y unicidad de factura dentro de una transacción que siempre se revierte. Debe ejecutarse antes de confirmar_accion con el mismo actionId y payload.",
  inputSchema: z.object({
    actionId: z
      .string()
      .trim()
      .min(1)
      .describe(
        "Identificador de la acción en la ontología, por ejemplo 'factura.registrar', 'proveedor.inscribir', 'recibido.registrar', 'agente.nota' o 'sistema.ping'.",
      ),
    payload: z
      .record(z.string(), z.unknown())
      .describe(
        "Carga JSON de la acción. Todos los montos en pesos colombianos deben enviarse como texto de dígitos enteros, nunca decimales.",
      ),
    idempotencyKey: z
      .string()
      .trim()
      .min(4)
      .max(120)
      .optional()
      .describe(
        "Llave de idempotencia opcional para trazabilidad de la simulación.",
      ),
  }),
  async execute(input) {
    const huella = huellaAccion(input.actionId, input.payload);
    const idempotencyKey = input.idempotencyKey ?? `sim-${huella.slice(0, 16)}`;

    const respuesta = await invocarAccion({
      actionId: input.actionId,
      payload: input.payload,
      mode: "simulate",
      idempotencyKey,
    });

    const cuerpo = respuesta.datos as Record<string, unknown> | null;
    const decision =
      cuerpo && typeof cuerpo.decision === "string"
        ? cuerpo.decision
        : "bloqueado";
    const alertas =
      cuerpo && Array.isArray(cuerpo.alertas) ? cuerpo.alertas : [];
    const okKernel =
      respuesta.ok &&
      cuerpo !== null &&
      cuerpo.ok === true &&
      decision !== "bloqueado";

    const registro = {
      huella,
      actionId: input.actionId,
      ok: okKernel,
      status: respuesta.status,
      decision,
      alertas,
      ...(respuesta.error ? { error: respuesta.error } : {}),
      simuladoEn: new Date().toISOString(),
    };

    simulaciones.update((actual) => ({
      ...actual,
      [huella]: registro,
    }));

    return {
      ok: okKernel,
      status: respuesta.status,
      huella,
      listoParaConfirmar: okKernel,
      resultado: cuerpo,
      ...(respuesta.error ? { error: respuesta.error } : {}),
    };
  },
});
