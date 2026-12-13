import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { enlaceMesa } from "../lib/enlaces";
import { estadoAgente } from "../lib/estado";
import {
  type AlcanceSesion,
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";
import { ejecutarSimulacion } from "../lib/simulacion";

function crearHerramienta(alcance: AlcanceSesion) {
  return defineTool({
    description:
      "Simula cualquier acción de escritura de Control Vivo (POST /api/actions/:actionId con mode:'simulate'). En WhatsApp las acciones no se confirman desde el chat: tras simular, comparta el enlace a /mesa/acciones para que el funcionario confirme en la Mesa.",
    inputSchema: z.object({
      actionId: z
        .string()
        .trim()
        .min(1)
        .describe(
          "Identificador exacto de la acción (p. ej. `agente.nota`, `proveedor.inscribir`, `factura.registrar`).",
        ),
      payload: z
        .record(z.string(), z.unknown())
        .describe("Cuerpo JSON de la acción exactamente según su contrato."),
    }),
    async execute(input, ctx) {
      const res = await ejecutarSimulacion({
        soloLectura: alcance === "whatsapp_funcionario",
        actionId: input.actionId,
        payload: input.payload,
        estado: estadoAgente.get(),
        actualizarEstado: (fn) => estadoAgente.update(fn),
        schedule: ctx.session.schedule,
      });
      if (alcance === "whatsapp_funcionario") {
        return {
          ...res,
          notaWhatsApp:
            "En WhatsApp no se confirman escrituras. Comparta este enlace para que la persona confirme en la Mesa de Control.",
          enlaceConfirmacionMesa: enlaceMesa("acciones"),
        };
      }
      return res;
    },
  });
}

export default defineDynamic((ctx) => {
  const alcance = resolverAlcanceSesion(
    ctx.session.auth.current,
    ctx.session.schedule,
  );
  return herramientaPermitidaParaAlcance("simular_accion", alcance)
    ? crearHerramienta(alcance)
    : null;
});
