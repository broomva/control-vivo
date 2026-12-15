/**
 * Extractor sin estado (seguro en múltiples workers serverless) de los
 * resultados de herramientas ejecutadas en una entrega de `eve`.
 *
 * Lee los hechos `call.settled` (`outcome === "completed"`) directamente desde
 * `delivery.stream()` —el registro durable de la entrega en `eve`—, sin
 * depender de ningún `Map` en memoria local del proceso.
 */

import { consumoModelo } from "./consumo";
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
  hash?: string,
): Promise<unknown[]> {
  if (typeof delivery.stream !== "function") {
    return [];
  }
  const resultados: unknown[] = [];
  const salidasPrivadas = new Set<string>();
  const herramientasConProcedencia = new Map<string, string>();
  for await (const evento of delivery.stream()) {
    if (hash && evento?.type === "usage.recorded") {
      const consumo = consumoModelo(hash, evento.data);
      if (consumo) console.info("agente.wa.consumo", consumo);
    }
    if (evento?.type === "call.requested") {
      const dato = evento.data as
        | { callId?: string; capability?: { kind?: string; name?: string } }
        | undefined;
      if (
        dato?.callId &&
        dato.capability?.kind === "tool" &&
        ["taller", "compromisos"].includes(dato.capability.name ?? "")
      )
        salidasPrivadas.add(dato.callId);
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
    if (data?.callId && salidasPrivadas.has(data.callId)) continue;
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

/**
 * Reserva el único caso del turno: un mensaje lleva un caso completo y el
 * texto del caso (PIE_CASO) dice cómo pedir otro. Devuelve false si el turno
 * ya tiene uno.
 */
export function reservarCaso(
  actualizar: (fn: (s: EstadoSesionAgente) => EstadoSesionAgente) => void,
): boolean {
  let reservado = false;
  actualizar((actual) => {
    if ((actual.casosEnTurno ?? 0) >= 1) return actual;
    reservado = true;
    return { ...actual, casosEnTurno: 1 };
  });
  return reservado;
}

/** Devuelve la reserva si la consulta no produjo un caso. */
export function liberarCaso(
  actualizar: (fn: (s: EstadoSesionAgente) => EstadoSesionAgente) => void,
) {
  actualizar((actual) => ({ ...actual, casosEnTurno: 0 }));
}
