import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { enlaceMesa } from "../lib/enlaces";
import { estadoAgente } from "../lib/estado";
import {
  type AlcanceSesion,
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
  resolverTurnoIdEnSesion,
} from "../lib/permisos-sesion";
import { ejecutarSimulacion } from "../lib/simulacion";
import { registrarResultadoHerramienta } from "../lib/turno-herramientas";

function crearHerramienta(alcance: AlcanceSesion, turnoId?: string) {
  return defineTool({
    description:
      "Simula cualquier acción de escritura de Control Vivo (POST /api/actions/:actionId con mode:'simulate'). En WhatsApp las acciones no se confirman desde el chat: tras simular, comparte el enlace a /mesa/acciones para que el funcionario confirme en la Mesa.",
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
        actionId: input.actionId,
        payload: input.payload,
        estado: estadoAgente.get(),
        actualizarEstado: (fn) => estadoAgente.update(fn),
        schedule: ctx.session.schedule,
      });
      const salida =
        alcance === "whatsapp_funcionario"
          ? {
              ...res,
              notaWhatsApp:
                "En WhatsApp no se confirman escrituras. Comparte este enlace para que la persona confirme en la Mesa de Control.",
              enlaceConfirmacionMesa: enlaceMesa("acciones"),
            }
          : res;
      registrarResultadoHerramienta(turnoId, salida);
      return salida;
    },
  });
}

export default defineDynamic((ctx) => {
  const alcance = resolverAlcanceSesion(
    ctx.session.auth.current,
    ctx.session.schedule,
  );
  return herramientaPermitidaParaAlcance("simular_accion", alcance)
    ? crearHerramienta(
        alcance,
        resolverTurnoIdEnSesion(ctx.session.auth.current),
      )
    : null;
});
