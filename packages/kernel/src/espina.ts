import { createHash } from "node:crypto";
import type { Decision } from "@control-vivo/ontology";
import type { Tx } from "./db";

/** JSON con las llaves ordenadas, para que el hash no dependa del orden. */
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

export interface EventoNuevo {
  workspaceId: string;
  actionId: string;
  usuarioId: string;
  rol: string;
  decision: Decision;
  payload: unknown;
  resultado: unknown;
}

export function hashEvento(
  prevHash: string | null,
  evento: EventoNuevo,
): string {
  return createHash("sha256")
    .update(prevHash ?? "")
    .update(jsonCanonico(evento))
    .digest("hex");
}

/**
 * Agrega un evento a la espina, encadenado al anterior del mismo workspace.
 * Quien llama debe tener bloqueada la fila del workspace, para que dos
 * eventos no se encadenen al mismo anterior.
 */
export async function agregarEvento(
  tx: Tx,
  evento: EventoNuevo,
): Promise<string> {
  const anterior = await tx.query<{ hash: string }>(
    "select hash from spine_events where workspace_id = $1 order by seq desc limit 1",
    [evento.workspaceId],
  );
  const prevHash = anterior.rows[0]?.hash ?? null;
  const hash = hashEvento(prevHash, evento);
  const insertado = await tx.query<{ id: string }>(
    `insert into spine_events
       (workspace_id, action_id, usuario_id, rol, decision, payload, resultado, prev_hash, hash)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9)
     returning id`,
    [
      evento.workspaceId,
      evento.actionId,
      evento.usuarioId,
      evento.rol,
      evento.decision,
      jsonCanonico(evento.payload),
      jsonCanonico(evento.resultado),
      prevHash,
      hash,
    ],
  );
  return insertado.rows[0].id;
}

export interface VerificacionEspina {
  eventos: number;
  integra: boolean;
  /** Secuencia del primer evento que no cuadra, si lo hay. */
  rotaEnSeq: string | null;
}

/** Recalcula la cadena completa de un workspace y dice si sigue íntegra. */
export async function verificarEspina(
  tx: Tx,
  workspaceId: string,
): Promise<VerificacionEspina> {
  const filas = await tx.query<{
    seq: string;
    action_id: string;
    usuario_id: string;
    rol: string;
    decision: Decision;
    payload: unknown;
    resultado: unknown;
    prev_hash: string | null;
    hash: string;
  }>(
    `select seq, action_id, usuario_id, rol, decision, payload, resultado, prev_hash, hash
       from spine_events where workspace_id = $1 order by seq`,
    [workspaceId],
  );
  let prevHash: string | null = null;
  for (const fila of filas.rows) {
    const esperado = hashEvento(prevHash, {
      workspaceId,
      actionId: fila.action_id,
      usuarioId: fila.usuario_id,
      rol: fila.rol,
      decision: fila.decision,
      payload: fila.payload,
      resultado: fila.resultado,
    });
    if (fila.prev_hash !== prevHash || fila.hash !== esperado) {
      return {
        eventos: filas.rows.length,
        integra: false,
        rotaEnSeq: fila.seq,
      };
    }
    prevHash = fila.hash;
  }
  return { eventos: filas.rows.length, integra: true, rotaEnSeq: null };
}
