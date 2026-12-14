import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { consultarCaso } from "../lib/casos";
import type { OpcionesHttp } from "../lib/cliente";
import { estadoAgente } from "../lib/estado";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";
import { liberarCaso, reservarCaso } from "../lib/turno-herramientas";

export const CASO_UNO_POR_MENSAJE =
  "Ya preparé un caso en este mensaje. Para otra alerta, envía otro mensaje con su ID de la Mesa o el contrato SECOP.";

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
      sinCaso: true as const,
    };
  }
  const respuesta = await consultarCaso(input, http);
  if (respuesta.ok && respuesta.datos?.texto) return respuesta.datos;
  return {
    texto:
      respuesta.error?.mensaje ??
      "No pude consultar el caso. Revisa la alerta en la Mesa.",
    sinCaso: true as const,
  };
}

/** Un caso por turno: la segunda llamada no consulta y explica cómo pedir otro. */
export async function prepararCasoDelTurno(
  input: z.infer<typeof entrada>,
  http: OpcionesHttp = {},
) {
  const actualizar = (fn: Parameters<typeof estadoAgente.update>[0]) =>
    estadoAgente.update(fn);
  if (!reservarCaso(actualizar))
    return { texto: CASO_UNO_POR_MENSAJE, sinCaso: true as const };
  let salida: Awaited<ReturnType<typeof ejecutarPrepararCaso>> | undefined;
  try {
    salida = await ejecutarPrepararCaso(input, http);
    return salida;
  } finally {
    // Sin caso (aviso o excepción), la reserva vuelve al turno.
    if (!salida || "sinCaso" in salida) liberarCaso(actualizar);
  }
}

const herramienta = defineTool({
  description:
    "Prepara un caso de control y borradores de solicitudes para revisión y radicación humana. Consulta la alerta registrada por ID, por código si hay una sola alerta abierta con ese código, o por ID de contrato SECOP (sus alertas abiertas; sin ninguna, la lectura pública). Devuelve los borradores para revisar y copiar; si el texto pasa de 4096 caracteres, los hechos y la referencia del contrato van una sola vez al inicio. Prepara un caso por mensaje: una segunda llamada en el mismo turno no consulta.",
  inputSchema: entrada,
  async execute(input) {
    return prepararCasoDelTurno(input);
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
