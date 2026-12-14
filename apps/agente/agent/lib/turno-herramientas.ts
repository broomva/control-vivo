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

function salidaDeCaso(resultado: unknown) {
  if (
    resultado &&
    typeof resultado === "object" &&
    "herramienta" in resultado &&
    resultado.herramienta === "preparar_caso" &&
    "salida" in resultado &&
    resultado.salida &&
    typeof resultado.salida === "object" &&
    "texto" in resultado.salida &&
    typeof resultado.salida.texto === "string"
  )
    return resultado.salida as { texto: string; sinCaso?: unknown };
}

/**
 * El texto del caso cuando el turno solo preparó ese caso: el canal lo
 * entrega íntegro en vez de la respuesta del modelo. Si el turno usó otra
 * herramienta (por ejemplo simular_accion, cuyo enlace debe llegar) o el caso
 * no salió (sinCaso), devuelve undefined y el canal entrega la respuesta del
 * modelo, que lleva todo lo pedido.
 */
export function textoDeCasoEnEntrega(resultados: readonly unknown[]) {
  const salidas = resultados.map(salidaDeCaso);
  if (salidas.some((s) => s === undefined)) return undefined;
  return salidas.find((s) => s !== undefined && s.sinCaso !== true)?.texto;
}
