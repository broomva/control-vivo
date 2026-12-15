import { leerLectura, type OpcionesHttp } from "./cliente";
import { LIMITE_LECTURA_ALERTAS } from "./etiquetas-alertas";
import type { AlcanceSesion } from "./permisos-sesion";
import { ejecutarRonda } from "./ronda";
import {
  CODIGOS_EXCLUIDOS_RONDA,
  type ContextoProgramado,
  type EstadoSesionAgente,
  type EvaluacionCambioRonda,
  evaluarCambioRonda,
  type SnapshotAlertas,
  type SnapshotTablero,
} from "./simulacion";

/** Tiempo máximo de inactividad antes de cerrar la sesión (30 minutos). */
export const LIMITE_INACTIVIDAD_SESION_MS = 30 * 60 * 1000;

/** Tope de tokens de entrada no cacheados por ventana de sesión. */
export const LIMITE_TOKENS_ENTRADA_VENTANA = 100_000;

/** Tope de tokens de salida generados por ventana de sesión. */
export const LIMITE_TOKENS_SALIDA_VENTANA = 16_000;

/** Máximo de llamadas al modelo (pasos) por turno interactivo interno. */
export const MAX_PASOS_TURNO_INTERACTIVO = 10;

/** Máximo de llamadas al modelo (pasos) por turno de ronda programada. */
export const MAX_PASOS_TURNO_PROGRAMADO = 6;

/** Máximo de llamadas al modelo (pasos) en WhatsApp para funcionario. */
export const MAX_PASOS_TURNO_WA_FUNCIONARIO = 6;

/** Máximo de llamadas al modelo (pasos) en WhatsApp público (conversacional acotado). */
export const MAX_PASOS_TURNO_WA_PUBLICO = 5;

export interface UsoTokensVentana {
  readonly inputTokens: number;
  readonly cacheReadTokens: number;
  readonly outputTokens: number;
}

/**
 * Predicado para `AgentLimitsDefinition.sessionUsage` en `eve@1.11.0`.
 * Se evalúa antes de cada llamada al modelo; devolver `true` detiene la
 * ejecución cuando se supera el presupuesto de tokens de entrada o salida.
 */
export function excedioUsoVentana(uso: {
  readonly window: UsoTokensVentana;
}): boolean {
  const entradaEfectiva = uso.window.inputTokens - uso.window.cacheReadTokens;
  return (
    entradaEfectiva >= LIMITE_TOKENS_ENTRADA_VENTANA ||
    uso.window.outputTokens >= LIMITE_TOKENS_SALIDA_VENTANA
  );
}

export interface ResultadoPasoModelo {
  excedido: boolean;
  pasos: number;
  limite: number;
  motivo?: string;
}

/**
 * Evalúa el tope de pasos antes de cada evento `model.requested`. Si excede el
 * máximo permitido para el tipo de turno, el hook llama `ctx.cancel(...)`
 * antes de que esa invocación al modelo se ejecute.
 */
export function evaluarLimitePasos(params: {
  pasosActuales: number;
  esProgramada: boolean;
  alcance?: AlcanceSesion;
}): ResultadoPasoModelo {
  const limite = params.esProgramada
    ? MAX_PASOS_TURNO_PROGRAMADO
    : params.alcance === "denegado"
      ? 0
      : params.alcance === "whatsapp_publico"
        ? MAX_PASOS_TURNO_WA_PUBLICO
        : params.alcance === "whatsapp_funcionario"
          ? MAX_PASOS_TURNO_WA_FUNCIONARIO
          : MAX_PASOS_TURNO_INTERACTIVO;
  const pasos = params.pasosActuales + 1;
  if (pasos > limite) {
    return {
      excedido: true,
      pasos,
      limite,
      motivo: `Límite máximo de pasos por turno alcanzado (${limite}).`,
    };
  }
  return { excedido: false, pasos, limite };
}

export type ResultadoPrechequeoRonda =
  | {
      continuar: true;
      inicioLecturaMs: number;
      tablero: SnapshotTablero;
      alertas: SnapshotAlertas;
      cambio: EvaluacionCambioRonda;
    }
  | {
      continuar: false;
      motivo: string;
    };

/**
 * Prechequeo en código ejecutado en el hook `turn.started` de una ronda
 * programada, antes de cualquier llamada al modelo. Consulta por HTTP el
 * tablero y las alertas operativas. Sin ambas lecturas no hay ronda.
 */
export async function prechequearRondaAntesDelModelo(
  http: OpcionesHttp = {},
): Promise<ResultadoPrechequeoRonda> {
  const inicioLecturaMs = Date.now();
  const [respTablero, respAlertas] = await Promise.all([
    leerLectura<SnapshotTablero>("/api/lecturas/tablero", undefined, http),
    leerLectura<SnapshotAlertas>(
      "/api/lecturas/alertas",
      {
        estado: "abierta",
        excluirCodigo: CODIGOS_EXCLUIDOS_RONDA.join(","),
        limite: LIMITE_LECTURA_ALERTAS,
      },
      http,
    ),
  ]);

  if (!respTablero.ok || !respTablero.datos) {
    return {
      continuar: false,
      motivo: `Prechequeo sin tablero (${respTablero.error?.codigo ?? "ERROR"}); se omite la ronda sin llamar al modelo.`,
    };
  }
  if (!respAlertas.ok || !respAlertas.datos) {
    return {
      continuar: false,
      motivo: `Prechequeo sin alertas (${respAlertas.error?.codigo ?? "ERROR"}); se omite la ronda sin llamar al modelo.`,
    };
  }

  const cambio = evaluarCambioRonda(respTablero.datos, respAlertas.datos);
  return {
    continuar: true,
    inicioLecturaMs,
    tablero: respTablero.datos,
    alertas: respAlertas.datos,
    cambio,
  };
}

export interface ControlTurnoHook {
  cancel(reason?: string): void;
  end(reason?: string): void;
}

/**
 * Lógica pura del hook `turn.started`: reinicia el contador de pasos del turno
 * y, si el turno proviene de una ronda programada, ejecuta el prechequeo HTTP
 * antes de cualquier llamada al modelo.
 */
export async function manejarInicioTurno(params: {
  schedule?: ContextoProgramado;
  actualizarEstado: (
    fn: (actual: EstadoSesionAgente) => EstadoSesionAgente,
  ) => void;
  control: ControlTurnoHook;
  http?: OpcionesHttp;
}): Promise<{ llamaraAlModelo: boolean; motivo?: string }> {
  params.actualizarEstado((actual) => ({
    ...actual,
    pasosEnTurno: 0,
    busquedasEnTurno: 0,
    casosEnTurno: 0,
  }));

  if (params.schedule === undefined) {
    return { llamaraAlModelo: true };
  }

  if (params.schedule.definition !== "ronda-control") {
    params.control.end("Ronda desconocida.");
    return { llamaraAlModelo: false };
  }
  const pre = await prechequearRondaAntesDelModelo(params.http);
  if (!pre.continuar) {
    params.control.end(pre.motivo);
    return { llamaraAlModelo: false, motivo: pre.motivo };
  }

  params.actualizarEstado((actual) => ({
    ...actual,
    ultimoTablero: pre.tablero,
    ultimasAlertas: pre.alertas,
  }));
  const motivo = await ejecutarRonda(params.schedule, pre, params.http);
  params.control.end(motivo);
  return { llamaraAlModelo: false, motivo };
}

/**
 * Lógica pura del hook `model.requested`: aplica el tope de pasos por turno
 * antes de cada llamada al modelo y cancela el turno si se supera.
 */
export function manejarSolicitudModelo(params: {
  schedule?: ContextoProgramado;
  alcance?: AlcanceSesion;
  estado: EstadoSesionAgente;
  actualizarEstado: (
    fn: (actual: EstadoSesionAgente) => EstadoSesionAgente,
  ) => void;
  control: Pick<ControlTurnoHook, "cancel">;
}): ResultadoPasoModelo {
  const resultado = evaluarLimitePasos({
    pasosActuales: params.estado.pasosEnTurno,
    esProgramada: params.schedule !== undefined,
    alcance: params.alcance,
  });

  params.actualizarEstado((actual) => ({
    ...actual,
    pasosEnTurno: resultado.pasos,
  }));

  if (resultado.excedido) {
    params.control.cancel(resultado.motivo);
  }
  return resultado;
}
