/**
 * El único camino de escritura. Toda acción pasa por `ejecutar`:
 *
 *   1. valida la acción, el rol y la entrada contra la ontología;
 *   2. abre una transacción y bloquea la fila del workspace (FOR UPDATE), que
 *      guarda el total del que salen todos los topes;
 *   3. corre el handler;
 *   4. `simulate` siempre revierte; `commit` confirma, guarda las alertas y
 *      agrega un evento encadenado a la espina. Un bloqueo revierte los
 *      efectos, pero deja el intento y su alerta registrados.
 */
import {
  type Alerta,
  buscarAccion,
  type Decision,
  type Modo,
  type Perfil,
  type ResultadoAccion,
  type Rol,
} from "@control-vivo/ontology";
import type { z } from "zod";
import { conTransaccion, type Tx } from "./db";
import { agregarEvento } from "./espina";

export interface Usuario {
  id: string;
  rol: Rol;
}

export interface WorkspaceBloqueado {
  id: string;
  nombre: string;
  perfil: Perfil;
  totalComprometidoCop: bigint;
}

export interface ContextoAccion {
  tx: Tx;
  /** Leído con FOR UPDATE: nadie más mueve dinero en este workspace a la vez. */
  workspace: WorkspaceBloqueado;
  usuario: Usuario;
  modo: Modo;
}

export interface SalidaHandler {
  decision: Decision;
  alertas: Alerta[];
  /** Los montos van como texto en pesos enteros. */
  datos: Record<string, unknown>;
}

export type Handler<E = unknown> = (
  contexto: ContextoAccion,
  entrada: E,
) => Promise<SalidaHandler>;

const handlers = new Map<string, Handler>();

/** Registra el handler de una acción definida en la ontología. */
export function registrarHandler<E extends z.ZodType>(
  definicion: { id: string; entrada: E },
  handler: Handler<z.infer<E>>,
): void {
  if (handlers.has(definicion.id)) {
    throw new Error(`La acción ${definicion.id} ya tiene handler`);
  }
  handlers.set(definicion.id, handler as Handler);
}

export interface SolicitudEjecucion {
  workspaceId: string;
  actionId: string;
  payload: unknown;
  mode: Modo;
  idempotencyKey: string;
  usuario: Usuario;
}

function rechazo(
  solicitud: SolicitudEjecucion,
  codigo: string,
  mensaje: string,
): ResultadoAccion {
  return {
    ok: false,
    actionId: solicitud.actionId,
    mode: solicitud.mode,
    decision: "bloqueado",
    alertas: [],
    datos: {},
    eventoId: null,
    repetido: false,
    error: { codigo, mensaje },
  };
}

async function bloquearWorkspace(
  tx: Tx,
  workspaceId: string,
): Promise<WorkspaceBloqueado | undefined> {
  const fila = await tx.query<{
    id: string;
    nombre: string;
    perfil: Perfil;
    total_comprometido_cop: string;
  }>(
    "select id, nombre, perfil, total_comprometido_cop from workspaces where id = $1 for update",
    [workspaceId],
  );
  const workspace = fila.rows[0];
  if (!workspace) {
    return undefined;
  }
  return {
    id: workspace.id,
    nombre: workspace.nombre,
    perfil: workspace.perfil,
    totalComprometidoCop: BigInt(workspace.total_comprometido_cop),
  };
}

async function registrar(
  tx: Tx,
  solicitud: SolicitudEjecucion,
  resultado: ResultadoAccion,
): Promise<ResultadoAccion> {
  const eventoId = await agregarEvento(tx, {
    workspaceId: solicitud.workspaceId,
    actionId: solicitud.actionId,
    usuarioId: solicitud.usuario.id,
    rol: solicitud.usuario.rol,
    decision: resultado.decision,
    payload: solicitud.payload,
    resultado: {
      decision: resultado.decision,
      alertas: resultado.alertas,
      datos: resultado.datos,
    },
  });
  for (const alerta of resultado.alertas) {
    await tx.query(
      `insert into alertas (workspace_id, evento_id, nivel, codigo, mensaje, datos)
       values ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        solicitud.workspaceId,
        eventoId,
        alerta.nivel,
        alerta.codigo,
        alerta.mensaje,
        JSON.stringify(alerta.datos ?? {}),
      ],
    );
  }
  const final = { ...resultado, eventoId };
  await tx.query(
    `insert into idempotency_keys (workspace_id, key, action_id, resultado)
     values ($1, $2, $3, $4::jsonb)`,
    [
      solicitud.workspaceId,
      solicitud.idempotencyKey,
      solicitud.actionId,
      JSON.stringify(final),
    ],
  );
  return final;
}

export async function ejecutar(
  solicitud: SolicitudEjecucion,
): Promise<ResultadoAccion> {
  const definicion = buscarAccion(solicitud.actionId);
  if (!definicion) {
    return rechazo(solicitud, "ACCION_DESCONOCIDA", "La acción no existe.");
  }
  const handler = handlers.get(solicitud.actionId);
  if (!handler) {
    return rechazo(
      solicitud,
      "ACCION_SIN_IMPLEMENTAR",
      "La acción está definida pero aún no tiene implementación.",
    );
  }
  if (!definicion.roles.includes(solicitud.usuario.rol)) {
    return rechazo(
      solicitud,
      "ROL_NO_AUTORIZADO",
      `El rol ${solicitud.usuario.rol} no puede ejecutar esta acción.`,
    );
  }
  const entrada = definicion.entrada.safeParse(solicitud.payload);
  if (!entrada.success) {
    return rechazo(
      solicitud,
      "ENTRADA_INVALIDA",
      entrada.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; "),
    );
  }

  const intento = await conTransaccion<{
    resultado: ResultadoAccion;
    registrarBloqueo: boolean;
  }>(async (tx) => {
    const workspace = await bloquearWorkspace(tx, solicitud.workspaceId);
    if (!workspace) {
      return {
        confirmar: false,
        valor: {
          resultado: rechazo(
            solicitud,
            "WORKSPACE_DESCONOCIDO",
            "El espacio de trabajo no existe.",
          ),
          registrarBloqueo: false,
        },
      };
    }
    if (solicitud.mode === "commit") {
      const previo = await tx.query<{
        action_id: string;
        resultado: ResultadoAccion;
      }>(
        "select action_id, resultado from idempotency_keys where workspace_id = $1 and key = $2",
        [solicitud.workspaceId, solicitud.idempotencyKey],
      );
      const guardado = previo.rows[0];
      if (guardado) {
        const resultado =
          guardado.action_id === solicitud.actionId
            ? { ...guardado.resultado, repetido: true }
            : rechazo(
                solicitud,
                "IDEMPOTENCIA_EN_CONFLICTO",
                "Esa idempotencyKey ya se usó con otra acción.",
              );
        return {
          confirmar: false,
          valor: { resultado, registrarBloqueo: false },
        };
      }
    }

    const salida = await handler(
      { tx, workspace, usuario: solicitud.usuario, modo: solicitud.mode },
      entrada.data,
    );
    const resultado: ResultadoAccion = {
      ok: salida.decision !== "bloqueado",
      actionId: solicitud.actionId,
      mode: solicitud.mode,
      decision: salida.decision,
      alertas: salida.alertas,
      datos: salida.datos,
      eventoId: null,
      repetido: false,
    };
    if (solicitud.mode === "simulate") {
      return {
        confirmar: false,
        valor: { resultado, registrarBloqueo: false },
      };
    }
    if (salida.decision === "bloqueado") {
      return { confirmar: false, valor: { resultado, registrarBloqueo: true } };
    }
    return {
      confirmar: true,
      valor: {
        resultado: await registrar(tx, solicitud, resultado),
        registrarBloqueo: false,
      },
    };
  });

  if (!intento.registrarBloqueo) {
    return intento.resultado;
  }
  // El bloqueo revirtió los efectos. El intento y su alerta sí quedan en la espina.
  return conTransaccion(async (tx) => {
    const workspace = await bloquearWorkspace(tx, solicitud.workspaceId);
    if (!workspace) {
      return { confirmar: false, valor: intento.resultado };
    }
    return {
      confirmar: true,
      valor: await registrar(tx, solicitud, intento.resultado),
    };
  });
}
