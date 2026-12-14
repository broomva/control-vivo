import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { consultarCaso } from "../lib/casos";
import type { OpcionesHttp } from "../lib/cliente";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";

const entrada = z.object({
  alerta: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .optional()
    .describe(
      "ID de la alerta de la Mesa o código exacto de la regla (solo alertas abiertas).",
    ),
  contrato: z
    .string()
    .trim()
    .min(4)
    .max(60)
    .optional()
    .describe("ID exacto del contrato en SECOP."),
});

export async function ejecutarPrepararCaso(
  input: z.infer<typeof entrada>,
  http: OpcionesHttp = {},
) {
  if (!input.alerta && !input.contrato) {
    return {
      texto:
        "Indícame la alerta de la Mesa o el identificador del contrato SECOP.",
    };
  }
  const respuesta = await consultarCaso(input, http);
  if (respuesta.ok && respuesta.datos?.texto) return respuesta.datos;
  return {
    texto:
      respuesta.error?.mensaje ??
      "No pude consultar el caso. Revisa la alerta en la Mesa.",
  };
}

const herramienta = defineTool({
  description:
    "Prepara un caso de control y borradores de solicitudes para revisión y radicación humana. Consulta la alerta registrada por ID, por código si hay una sola alerta abierta con ese código, o por ID de contrato SECOP. Devuelve los borradores para revisar y copiar; si el texto pasa de 4096 caracteres, los hechos y la referencia del contrato van una sola vez al inicio.",
  inputSchema: entrada,
  async execute(input) {
    return ejecutarPrepararCaso(input);
  },
});

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "preparar_caso",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? herramienta
    : null,
);
