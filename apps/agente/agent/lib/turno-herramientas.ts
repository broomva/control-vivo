/**
 * Extractor sin estado (seguro en múltiples workers serverless) de los
 * resultados de herramientas ejecutadas en una entrega de `eve`.
 *
 * Lee los hechos `call.settled` (`outcome === "completed"`) directamente desde
 * `delivery.stream()` —el registro durable de la entrega en `eve`—, sin
 * depender de ningún `Map` en memoria local del proceso.
 */

import type { EstadoSesionAgente } from "./simulacion";

export interface EntregaConStream {
  stream?: () => AsyncIterable<{
    readonly type?: string;
    readonly data?: unknown;
  }>;
}

const MAX_RESULTADOS_POR_ENTREGA = 40;

/**
 * Recorre el flujo durable de una entrega de `eve` y devuelve la lista de
 * salidas (`data.output`) de cada herramienta completada en ese turno.
 */
export async function extraerResultadosHerramientasDeEntrega(
  delivery: EntregaConStream,
): Promise<unknown[]> {
  if (typeof delivery.stream !== "function") {
    return [];
  }
  const resultados: unknown[] = [];
  const herramientasConProcedencia = new Map<string, string>();
  for await (const evento of delivery.stream()) {
    if (evento?.type === "call.requested") {
      const dato = evento.data as
        | { callId?: string; capability?: { kind?: string; name?: string } }
        | undefined;
      if (
        dato?.callId &&
        dato.capability?.kind === "tool" &&
        (dato.capability.name === "buscar_en_la_web" ||
          dato.capability.name === "preparar_caso")
      )
        herramientasConProcedencia.set(dato.callId, dato.capability.name);
    }
    if (evento?.type !== "call.settled") continue;
    const data = evento.data as
      | { callId?: string; outcome?: unknown; output?: unknown }
      | null
      | undefined;
    if (
      data &&
      data.outcome === "completed" &&
      data.output !== undefined &&
      resultados.length < MAX_RESULTADOS_POR_ENTREGA
    ) {
      const herramienta =
        data.callId && herramientasConProcedencia.get(data.callId);
      if (herramienta) {
        resultados.push({
          herramienta,
          salida: data.output,
        });
      } else if (
        data.output &&
        typeof data.output === "object" &&
        "herramienta" in data.output
      ) {
        // Un resultado ajeno no puede atribuirse a sí mismo una herramienta.
        resultados.push({ salida: data.output });
      } else resultados.push(data.output);
    }
  }
  return resultados;
}

export function reservarBusqueda(
  actualizar: (fn: (s: EstadoSesionAgente) => EstadoSesionAgente) => void,
) {
  actualizar((actual) => {
    const usadas = actual.busquedasEnTurno ?? 0;
    if (usadas >= 2) throw new Error("LIMITE_BUSQUEDAS_TURNO");
    return { ...actual, busquedasEnTurno: usadas + 1 };
  });
}

/** Máximo de `texto` que acepta /api/agente/envio-conversacional. */
export const LIMITE_TEXTO_ENVIO = 4096;

/** Sin cifras: la guarda de salida rechaza números que no vengan de una herramienta. */
export const AVISO_CASOS_PENDIENTES =
  "Preparé más casos de los que caben en un mensaje. Pide cada alerta por separado para recibir el resto.";

/**
 * Los textos de los casos preparados en la entrega, uno por llamada y en
 * orden: si el turno preparó dos alertas, la respuesta lleva las dos, aunque
 * sus borradores coincidan (no se deduplica por texto: dos alertas distintas
 * pueden generar el mismo borrador). El envío admite LIMITE_TEXTO_ENVIO
 * caracteres: entran casos completos mientras quepan y, si alguno no cabe, el
 * mensaje lo dice en vez de perderlo en silencio.
 */
export function textoDeCasoEnEntrega(resultados: readonly unknown[]) {
  const textos: string[] = [];
  for (const resultado of resultados) {
    if (
      resultado &&
      typeof resultado === "object" &&
      "herramienta" in resultado &&
      resultado.herramienta === "preparar_caso" &&
      "salida" in resultado &&
      resultado.salida &&
      typeof resultado.salida === "object" &&
      "texto" in resultado.salida &&
      typeof resultado.salida.texto === "string" &&
      resultado.salida.texto.trim()
    )
      textos.push(resultado.salida.texto.trim());
  }
  if (textos.length === 0) return undefined;
  const unido = textos.join("\n\n");
  if (unido.length <= LIMITE_TEXTO_ENVIO) return unido;
  const caben: string[] = [];
  for (const texto of textos) {
    const prueba = [...caben, texto, AVISO_CASOS_PENDIENTES].join("\n\n");
    if (prueba.length > LIMITE_TEXTO_ENVIO) break;
    caben.push(texto);
  }
  return [...caben, AVISO_CASOS_PENDIENTES].join("\n\n");
}
