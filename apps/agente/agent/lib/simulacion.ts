import { createHash, randomUUID } from "node:crypto";
import { invocarAccion, type OpcionesHttp } from "./cliente";

export const CODIGO_ALERTA_NOTA_AGENTE = "AGENTE_NOTA";
export const CODIGO_ALERTA_MENSAJE_AGENTE = "AGENTE_MENSAJE";
export const CODIGOS_EXCLUIDOS_RONDA = [
  CODIGO_ALERTA_NOTA_AGENTE,
  CODIGO_ALERTA_MENSAJE_AGENTE,
] as const;
export const MAX_RESUMEN_NOTA_PROGRAMADA = 500;
export const MAX_REFERENCIAS_NOTA = 20;
export const MAX_LARGO_REFERENCIA = 160;
const VENTANA_RONDA_MS = 10 * 60_000;

export type DecisionConfirmable = "permitido" | "revision";

export interface ContextoProgramado {
  readonly definition: string;
  readonly instance?: string;
  readonly occurrenceId?: string;
}

export interface SnapshotRubro {
  rubroId: string;
  codigo: string;
  congelado: boolean;
  sinRespaldoCop: string;
}

export interface SnapshotTablero {
  totalComprometidoCop: string;
  rubros: SnapshotRubro[];
  alertasAbiertas: number;
  actualizadoEn: string;
}

export interface SnapshotAlerta {
  id: string;
  codigo: string;
  nivel: string;
  mensaje: string;
  creadoEn: string;
}

export interface UltimaNotaAgente {
  eventoId: string;
  resumen: string;
  referencias: string[];
  creadoEn: string;
}

export interface SnapshotAlertas {
  alertas: SnapshotAlerta[];
  ultimaNotaAgente: UltimaNotaAgente | null;
  consultadoEn: string;
}

export interface EvaluacionCambioRonda {
  cambioDetectado: boolean;
  cursorAnterior: string | null;
  cursorActual: string;
  huellaEstadoAnterior: string | null;
  huellaEstadoActual: string;
  alertasNuevas: SnapshotAlerta[];
  rubrosCongelados: SnapshotRubro[];
}

export interface AutorizacionSimulacion {
  llaveConfirmacion: string;
  huella: string;
  actionId: string;
  decision: DecisionConfirmable;
  alertas: unknown[];
  estado: "pendiente" | "error_transitorio" | "confirmada" | "rechazada";
  simuladoEn: string;
  confirmadoEn?: string;
  esProgramada: boolean;
  claveOcurrencia?: string;
}

export interface EstadoSesionAgente {
  autorizaciones: Record<string, AutorizacionSimulacion>;
  notasProgramadasPorOcurrencia: Record<string, number>;
  pasosEnTurno: number;
  ultimoTablero?: SnapshotTablero;
  ultimasAlertas?: SnapshotAlertas;
}

export function crearEstadoInicial(): EstadoSesionAgente {
  return {
    autorizaciones: {},
    notasProgramadasPorOcurrencia: {},
    pasosEnTurno: 0,
  };
}

/** JSON con llaves ordenadas para que la huella no dependa del orden. */
export function jsonCanonico(valor: unknown): string {
  if (valor === null || typeof valor !== "object") {
    return JSON.stringify(valor ?? null);
  }
  if (Array.isArray(valor)) {
    return `[${valor.map(jsonCanonico).join(",")}]`;
  }
  const objeto = valor as Record<string, unknown>;
  const pares = Object.keys(objeto)
    .filter((llave) => objeto[llave] !== undefined)
    .sort()
    .map((llave) => `${JSON.stringify(llave)}:${jsonCanonico(objeto[llave])}`);
  return `{${pares.join(",")}}`;
}

export function huellaAccion(
  actionId: string,
  payload: Record<string, unknown>,
): string {
  return createHash("sha256")
    .update(jsonCanonico({ actionId, payload }))
    .digest("hex");
}

function esDecisionConfirmable(
  decision: unknown,
): decision is DecisionConfirmable {
  return decision === "permitido" || decision === "revision";
}

function formatearSlotUtc(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}Z`;
}

/**
 * Deriva en código una llave de idempotencia determinística por ocurrencia
 * programada, a partir de la marca temporal de la ocurrencia (nunca provista
 * por el modelo).
 */
export function claveOcurrenciaProgramada(
  schedule: ContextoProgramado,
  ahora: Date = new Date(),
): string {
  const def =
    schedule.definition.replace(/[^a-zA-Z0-9_-]/gu, "-").slice(0, 32) ||
    "ronda";
  let msBase = ahora.getTime();
  if (schedule.occurrenceId) {
    const parsed = Date.parse(schedule.occurrenceId);
    if (!Number.isNaN(parsed)) {
      msBase = parsed;
    }
  }
  const slotMs = Math.floor(msBase / VENTANA_RONDA_MS) * VENTANA_RONDA_MS;
  return `ronda-${def}-${formatearSlotUtc(slotMs)}`;
}

export function calcularHuellaRubrosCongelados(
  tablero: SnapshotTablero,
): string {
  const congelados = tablero.rubros
    .filter((r) => r.congelado || r.sinRespaldoCop !== "0")
    .map((r) => `${r.rubroId}:${r.codigo}:${r.sinRespaldoCop}`)
    .sort();
  return createHash("sha256")
    .update(jsonCanonico(congelados))
    .digest("hex")
    .slice(0, 16);
}

export function extraerHuellaAnterior(
  ultimaNota: UltimaNotaAgente | null,
): string | null {
  if (!ultimaNota) {
    return null;
  }
  for (const ref of ultimaNota.referencias) {
    if (ref.startsWith("estado:")) {
      const valor = ref.slice("estado:".length).trim();
      if (valor.length > 0) {
        return valor;
      }
    }
  }
  return null;
}

/**
 * Determina si ocurrió algún cambio operativo desde la última `agente.nota`
 * confirmada, usando el cursor almacenado en esa nota (leído desde el API,
 * sin tabla nueva) y excluyendo siempre las alertas `AGENTE_NOTA`.
 */
export function evaluarCambioRonda(
  tablero: SnapshotTablero,
  alertasSnapshot: SnapshotAlertas,
): EvaluacionCambioRonda {
  const cursorAnterior = alertasSnapshot.ultimaNotaAgente?.creadoEn ?? null;
  const cursorAnteriorMs =
    cursorAnterior !== null ? Date.parse(cursorAnterior) : Number.NaN;
  const huellaEstadoAnterior = extraerHuellaAnterior(
    alertasSnapshot.ultimaNotaAgente,
  );

  const alertasOperativas = alertasSnapshot.alertas.filter(
    (a) =>
      a.codigo !== CODIGO_ALERTA_NOTA_AGENTE &&
      a.codigo !== CODIGO_ALERTA_MENSAJE_AGENTE,
  );
  const alertasNuevas = alertasOperativas.filter((a) => {
    if (Number.isNaN(cursorAnteriorMs)) {
      return true;
    }
    return Date.parse(a.creadoEn) > cursorAnteriorMs;
  });

  const rubrosCongelados = tablero.rubros.filter(
    (r) => r.congelado || r.sinRespaldoCop !== "0",
  );
  const huellaEstadoActual = calcularHuellaRubrosCongelados(tablero);

  const cambioEnCongelados =
    huellaEstadoAnterior === null
      ? rubrosCongelados.length > 0
      : huellaEstadoActual !== huellaEstadoAnterior;

  const cambioDetectado = alertasNuevas.length > 0 || cambioEnCongelados;

  return {
    cambioDetectado,
    cursorAnterior,
    cursorActual: alertasSnapshot.consultadoEn || new Date().toISOString(),
    huellaEstadoAnterior,
    huellaEstadoActual,
    alertasNuevas,
    rubrosCongelados,
  };
}

/**
 * Fija en código el origen programado, los marcadores de cursor/estado y los
 * límites de longitud para una `agente.nota` emitida durante una ronda.
 */
export function normalizarPayloadNotaProgramada(
  schedule: ContextoProgramado,
  payload: Record<string, unknown>,
  cambio: EvaluacionCambioRonda,
):
  | { ok: true; payload: { resumen: string; referencias: string[] } }
  | { ok: false; error: { codigo: string; mensaje: string } } {
  const resumenRaw =
    typeof payload.resumen === "string" ? payload.resumen.trim() : "";
  if (!resumenRaw) {
    return {
      ok: false,
      error: {
        codigo: "RESUMEN_REQUERIDO",
        mensaje:
          "La nota de ronda programada debe incluir un 'resumen' no vacío.",
      },
    };
  }
  if (resumenRaw.length > MAX_RESUMEN_NOTA_PROGRAMADA) {
    return {
      ok: false,
      error: {
        codigo: "RESUMEN_DEMASIADO_LARGO",
        mensaje: `El resumen de una ronda programada no puede superar ${MAX_RESUMEN_NOTA_PROGRAMADA} caracteres.`,
      },
    };
  }

  const prefijosReservados = ["origen:", "cursor:", "estado:"];
  const refsModelo = Array.isArray(payload.referencias)
    ? payload.referencias
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(
          (item) =>
            item.length > 0 &&
            item.length <= MAX_LARGO_REFERENCIA &&
            !prefijosReservados.some((prefijo) => item.startsWith(prefijo)),
        )
    : [];

  const refsFijas = [
    `origen:schedule:${schedule.definition}`,
    `cursor:${cambio.cursorActual}`,
    `estado:${cambio.huellaEstadoActual}`,
  ];
  const maxExtras = MAX_REFERENCIAS_NOTA - refsFijas.length;

  return {
    ok: true,
    payload: {
      resumen: resumenRaw,
      referencias: [...refsFijas, ...refsModelo.slice(0, maxExtras)],
    },
  };
}

export type DecisionAprobacion =
  | "user-approval"
  | "approved"
  | { type: "denied"; reason: string };

/**
 * Política de aprobación para `confirmar_accion`:
 * - Turnos interactivos: siempre exigen aprobación humana (`"user-approval"`).
 * - Turnos programados: únicamente `agente.nota` sin prompt interactivo; toda
 *   otra acción queda denegada en código.
 */
export function evaluarAprobacionConfirmacion(params: {
  schedule?: ContextoProgramado;
  toolInput?: { actionId?: string };
}): DecisionAprobacion {
  if (params.schedule !== undefined) {
    if (params.toolInput?.actionId === "agente.nota") {
      return "approved";
    }
    return {
      type: "denied",
      reason:
        "Una ronda programada solo puede confirmar agente.nota; cualquier otra acción requiere aprobación humana interactiva.",
    };
  }
  return "user-approval";
}

export interface ParamsSimulacion {
  soloLectura?: boolean;
  actionId: string;
  payload: Record<string, unknown>;
  estado: EstadoSesionAgente;
  actualizarEstado: (
    fn: (actual: EstadoSesionAgente) => EstadoSesionAgente,
  ) => void;
  schedule?: ContextoProgramado;
  ahora?: Date;
  http?: OpcionesHttp;
}

export async function ejecutarSimulacion(params: ParamsSimulacion) {
  const ahora = params.ahora ?? new Date();
  if (params.actionId === "agente.verificar") {
    return {
      ok: false,
      status: 0,
      listoParaConfirmar: false,
      llaveConfirmacion: null,
      resultado: null,
      error: {
        codigo: "HERRAMIENTA_REQUERIDA",
        mensaje: "Use verificar_proveedor desde una sesión habilitada.",
      },
    };
  }
  let payloadEfectivo: Record<string, unknown> = params.payload;
  let claveOcurrencia: string | undefined;

  if (params.schedule !== undefined) {
    if (params.actionId !== "agente.nota") {
      return {
        ok: false,
        status: 0,
        listoParaConfirmar: false,
        llaveConfirmacion: null,
        resultado: null,
        error: {
          codigo: "ACCION_NO_PERMITIDA_EN_RONDA",
          mensaje:
            "Una ronda programada solo puede simular y registrar 'agente.nota'.",
        },
      };
    }
    claveOcurrencia = claveOcurrenciaProgramada(params.schedule, ahora);
    if (
      (params.estado.notasProgramadasPorOcurrencia[claveOcurrencia] ?? 0) >= 1
    ) {
      return {
        ok: false,
        status: 0,
        listoParaConfirmar: false,
        llaveConfirmacion: null,
        resultado: null,
        error: {
          codigo: "LIMITE_RONDA_ALCANZADO",
          mensaje:
            "Ya se confirmó una nota de control en esta ocurrencia programada.",
        },
      };
    }
    if (!params.estado.ultimoTablero || !params.estado.ultimasAlertas) {
      return {
        ok: false,
        status: 0,
        listoParaConfirmar: false,
        llaveConfirmacion: null,
        resultado: null,
        error: {
          codigo: "LECTURAS_DE_RONDA_REQUERIDAS",
          mensaje:
            "En una ronda programada debes consultar leer_tablero y leer_alertas antes de simular agente.nota.",
        },
      };
    }
    const cambio = evaluarCambioRonda(
      params.estado.ultimoTablero,
      params.estado.ultimasAlertas,
    );
    if (!cambio.cambioDetectado) {
      return {
        ok: false,
        status: 0,
        listoParaConfirmar: false,
        llaveConfirmacion: null,
        resultado: null,
        error: {
          codigo: "SIN_CAMBIOS_EN_RONDA",
          mensaje:
            "No hubo alertas operativas nuevas ni cambios en rubros congelados desde la última nota registrada.",
        },
      };
    }
    const normalizado = normalizarPayloadNotaProgramada(
      params.schedule,
      params.payload,
      cambio,
    );
    if (!normalizado.ok) {
      return {
        ok: false,
        status: 0,
        listoParaConfirmar: false,
        llaveConfirmacion: null,
        resultado: null,
        error: normalizado.error,
      };
    }
    payloadEfectivo = normalizado.payload;
  }

  const simKey = `sim-${randomUUID()}`;
  const respuesta = await invocarAccion(
    {
      actionId: params.actionId,
      payload: payloadEfectivo,
      mode: "simulate",
      idempotencyKey: simKey,
    },
    params.http,
  );

  const cuerpo = respuesta.datos as Record<string, unknown> | null;
  const decisionCruda =
    cuerpo && typeof cuerpo.decision === "string"
      ? cuerpo.decision
      : "bloqueado";
  const alertas = cuerpo && Array.isArray(cuerpo.alertas) ? cuerpo.alertas : [];
  const confirmable =
    respuesta.ok &&
    cuerpo !== null &&
    cuerpo.ok === true &&
    esDecisionConfirmable(decisionCruda);

  if (!confirmable) {
    return {
      ok: false,
      status: respuesta.status,
      decision: decisionCruda,
      alertas,
      listoParaConfirmar: false,
      llaveConfirmacion: null,
      payloadEfectivo,
      resultado: cuerpo,
      ...(respuesta.error ? { error: respuesta.error } : {}),
    };
  }

  if (params.soloLectura) {
    return {
      ok: true,
      status: respuesta.status,
      decision: decisionCruda,
      alertas,
      listoParaConfirmar: false,
      llaveConfirmacion: null,
      payloadEfectivo,
      resultado: cuerpo,
    };
  }

  const llaveConfirmacion =
    claveOcurrencia !== undefined ? claveOcurrencia : `agt-${randomUUID()}`;
  const huella = huellaAccion(params.actionId, payloadEfectivo);
  const autorizacion: AutorizacionSimulacion = {
    llaveConfirmacion,
    huella,
    actionId: params.actionId,
    decision: decisionCruda,
    alertas,
    estado: "pendiente",
    simuladoEn: ahora.toISOString(),
    esProgramada: params.schedule !== undefined,
    ...(claveOcurrencia !== undefined ? { claveOcurrencia } : {}),
  };

  params.actualizarEstado((actual) => ({
    ...actual,
    autorizaciones: {
      ...actual.autorizaciones,
      [llaveConfirmacion]: autorizacion,
    },
  }));

  return {
    ok: true,
    status: respuesta.status,
    decision: decisionCruda,
    alertas,
    listoParaConfirmar: true,
    llaveConfirmacion,
    payloadEfectivo,
    resultado: cuerpo,
  };
}

export interface ParamsConfirmacion {
  actionId: string;
  payload: Record<string, unknown>;
  llaveConfirmacion: string;
  estado: EstadoSesionAgente;
  actualizarEstado: (
    fn: (actual: EstadoSesionAgente) => EstadoSesionAgente,
  ) => void;
  schedule?: ContextoProgramado;
  ahora?: Date;
  http?: OpcionesHttp;
}

export async function ejecutarConfirmacion(params: ParamsConfirmacion) {
  const ahora = params.ahora ?? new Date();

  if (params.schedule !== undefined && params.actionId !== "agente.nota") {
    return {
      ok: false,
      status: 0,
      confirmado: false,
      error: {
        codigo: "ACCION_NO_PERMITIDA_EN_RONDA",
        mensaje: "Una ronda programada solo puede confirmar 'agente.nota'.",
      },
    };
  }

  const autorizacion = params.estado.autorizaciones[params.llaveConfirmacion];
  if (!autorizacion) {
    return {
      ok: false,
      status: 0,
      confirmado: false,
      error: {
        codigo: "SIMULACION_REQUERIDA",
        mensaje:
          "No existe una simulación válida para esa llaveConfirmacion. Ejecuta simular_accion primero y usa exactamente la llave devuelta.",
      },
    };
  }

  let claveOcurrencia: string | undefined;
  if (params.schedule !== undefined) {
    if (!autorizacion.esProgramada || !autorizacion.claveOcurrencia) {
      return {
        ok: false,
        status: 0,
        confirmado: false,
        error: {
          codigo: "LLAVE_OCURRENCIA_INVALIDA",
          mensaje:
            "En una ronda programada solo puede confirmarse una simulación emitida dentro de la misma ronda.",
        },
      };
    }
    claveOcurrencia = autorizacion.claveOcurrencia;
    if (params.llaveConfirmacion !== claveOcurrencia) {
      return {
        ok: false,
        status: 0,
        confirmado: false,
        error: {
          codigo: "LLAVE_OCURRENCIA_INVALIDA",
          mensaje:
            "En una ronda programada la llave de confirmación debe corresponder exactamente a la ocurrencia simulada.",
        },
      };
    }
    if (
      (params.estado.notasProgramadasPorOcurrencia[claveOcurrencia] ?? 0) >= 1
    ) {
      return {
        ok: false,
        status: 0,
        confirmado: false,
        error: {
          codigo: "LIMITE_RONDA_ALCANZADO",
          mensaje:
            "Solo se permite una nota por ocurrencia programada; esta ocurrencia ya registró su nota.",
        },
      };
    }
  }

  if (autorizacion.estado === "confirmada") {
    return {
      ok: false,
      status: 0,
      confirmado: false,
      error: {
        codigo: "AUTORIZACION_CONSUMIDA",
        mensaje:
          "Esta simulación ya fue confirmada y consumida. Ejecuta una nueva simulación para otra operación.",
      },
    };
  }

  if (autorizacion.estado === "rechazada") {
    return {
      ok: false,
      status: 0,
      confirmado: false,
      error: {
        codigo: "AUTORIZACION_INVALIDADA",
        mensaje:
          "Esta simulación fue rechazada previamente por el kernel y no puede reintentarse.",
      },
    };
  }

  const huellaActual = huellaAccion(params.actionId, params.payload);
  if (
    autorizacion.actionId !== params.actionId ||
    autorizacion.huella !== huellaActual
  ) {
    return {
      ok: false,
      status: 0,
      confirmado: false,
      error: {
        codigo: "PAYLOAD_NO_COINCIDE",
        mensaje:
          "El actionId o el payload no coinciden con los simulados para esta llaveConfirmacion.",
      },
    };
  }

  const respuesta = await invocarAccion(
    {
      actionId: params.actionId,
      payload: params.payload,
      mode: "commit",
      idempotencyKey: autorizacion.llaveConfirmacion,
    },
    params.http,
  );

  const cuerpo = respuesta.datos as Record<string, unknown> | null;
  const confirmado = respuesta.ok && cuerpo !== null && cuerpo.ok === true;
  const esTransitorio = respuesta.status === 0 || respuesta.status >= 500;

  params.actualizarEstado((actual) => {
    const previa = actual.autorizaciones[params.llaveConfirmacion];
    if (!previa) {
      return actual;
    }
    const nuevoEstado: AutorizacionSimulacion["estado"] = confirmado
      ? "confirmada"
      : esTransitorio
        ? "error_transitorio"
        : "rechazada";

    const notasActualizadas =
      confirmado && claveOcurrencia !== undefined
        ? {
            ...actual.notasProgramadasPorOcurrencia,
            [claveOcurrencia]:
              (actual.notasProgramadasPorOcurrencia[claveOcurrencia] ?? 0) + 1,
          }
        : actual.notasProgramadasPorOcurrencia;

    return {
      ...actual,
      autorizaciones: {
        ...actual.autorizaciones,
        [params.llaveConfirmacion]: {
          ...previa,
          estado: nuevoEstado,
          ...(confirmado ? { confirmadoEn: ahora.toISOString() } : {}),
        },
      },
      notasProgramadasPorOcurrencia: notasActualizadas,
    };
  });

  return {
    ok: confirmado,
    status: respuesta.status,
    confirmado,
    resultado: cuerpo,
    ...(respuesta.error ? { error: respuesta.error } : {}),
  };
}
