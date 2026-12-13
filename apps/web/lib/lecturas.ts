/**
 * Lecturas de la Mesa de Control que el kernel aún no expone. Solo leen
 * (`conLectura`), siempre filtradas por workspace, y los montos salen como
 * texto en pesos enteros.
 */
import { conLectura, type Tx, verificarEspina } from "@control-vivo/kernel";
import type { Decision, NivelAlerta } from "@control-vivo/ontology";
import { formatearCop } from "./formato";
import type { Fuente, Opcion } from "./formulario";

import { etiquetaRues } from "./verificacion-proveedor";

export interface AlertaFila {
  id: string;
  nivel: NivelAlerta;
  codigo: string;
  mensaje: string;
  datos: Record<string, unknown>;
  estado: "abierta" | "resuelta";
  creadoEn: string;
  actionId: string | null;
}

export interface Alertas {
  /** Las más recientes, hasta `limite`. */
  filas: AlertaFila[];
  /** Cuántas hay en total con el mismo filtro, sin el límite. */
  total: number;
}

export async function leerAlertas(
  workspaceId: string,
  { soloAbiertas = true, limite = 200 } = {},
): Promise<Alertas> {
  return conLectura(async (tx) => {
    const filas = await tx.query<{
      id: string;
      nivel: NivelAlerta;
      codigo: string;
      mensaje: string;
      datos: Record<string, unknown>;
      estado: "abierta" | "resuelta";
      creado_en: Date;
      action_id: string | null;
    }>(
      `select a.id, a.nivel, a.codigo, a.mensaje, a.datos, a.estado, a.creado_en,
              e.action_id
         from alertas a
         left join spine_events e
           on e.id = a.evento_id and e.workspace_id = a.workspace_id
        where a.workspace_id = $1 and ($2::boolean = false or a.estado = 'abierta')
        order by a.creado_en desc, a.id
        limit $3`,
      [workspaceId, soloAbiertas, limite],
    );
    const conteo = await tx.query<{ total: string }>(
      `select count(*)::text as total from alertas
        where workspace_id = $1 and ($2::boolean = false or estado = 'abierta')`,
      [workspaceId, soloAbiertas],
    );
    return {
      filas: filas.rows.map((fila) => ({
        id: fila.id,
        nivel: fila.nivel,
        codigo: fila.codigo,
        mensaje: fila.mensaje,
        datos: fila.datos,
        estado: fila.estado,
        creadoEn: fila.creado_en.toISOString(),
        actionId: fila.action_id,
      })),
      total: Number(conteo.rows[0].total),
    };
  });
}

export interface EventoFila {
  seq: string;
  id: string;
  actionId: string;
  usuarioId: string;
  rol: string;
  decision: Decision;
  creadoEn: string;
  hash: string;
}

export interface Espina {
  eventos: EventoFila[];
  total: number;
  integra: boolean;
  rotaEnSeq: string | null;
}

export async function leerEspina(
  workspaceId: string,
  limite = 200,
): Promise<Espina> {
  return conLectura(async (tx) => {
    // Una sola foto para verificar y listar: el conteo y la lista cuadran
    // aunque entre un evento en medio. Va antes de cualquier consulta.
    await tx.query("set transaction isolation level repeatable read");
    const verificacion = await verificarEspina(tx, workspaceId);
    const filas = await tx.query<{
      seq: string;
      id: string;
      action_id: string;
      usuario_id: string;
      rol: string;
      decision: Decision;
      creado_en: Date;
      hash: string;
    }>(
      `select seq::text as seq, id, action_id, usuario_id, rol, decision, creado_en, hash
         from spine_events where workspace_id = $1
        order by spine_events.seq desc limit $2`,
      [workspaceId, limite],
    );
    return {
      eventos: filas.rows.map((fila) => ({
        seq: fila.seq,
        id: fila.id,
        actionId: fila.action_id,
        usuarioId: fila.usuario_id,
        rol: fila.rol,
        decision: fila.decision,
        creadoEn: fila.creado_en.toISOString(),
        hash: fila.hash,
      })),
      total: verificacion.eventos,
      integra: verificacion.integra,
      rotaEnSeq: verificacion.rotaEnSeq,
    };
  });
}

/** Filas para los selectores del formulario genérico, por tabla. */
export async function leerOpciones(
  workspaceId: string,
): Promise<Record<Fuente, Opcion[]>> {
  return conLectura(async (tx) => {
    const consulta = async (sql: string): Promise<Opcion[]> =>
      (
        await tx.query<Opcion & { monto?: string }>(sql, [workspaceId])
      ).rows.map(({ valor, etiqueta, monto }) => ({
        valor,
        etiqueta: monto ? `${etiqueta} · ${formatearCop(monto)}` : etiqueta,
      }));
    return {
      rubros: await consulta(
        `select id::text as valor, codigo || ' · ' || nombre as etiqueta
           from rubros where workspace_id = $1 order by es_reserva, urgencia, codigo`,
      ),
      actores: await consulta(
        `select id::text as valor, nombre || ' (' || tipo || ')' as etiqueta
           from actores where workspace_id = $1 order by nombre`,
      ),
      proveedores: (
        await tx.query<{
          valor: string;
          etiqueta: string;
          verificacion: unknown;
        }>(
          `select id as valor, razon_social || ' · ' || estado as etiqueta,
           jsonb_build_object('resultadoRues',verificacion->>'resultadoRues','verificadoEn',verificacion->>'verificadoEn') as verificacion
           from proveedores where workspace_id = $1 order by razon_social`,
          [workspaceId],
        )
      ).rows.map(({ valor, etiqueta, verificacion }) => ({
        valor,
        etiqueta: `${etiqueta} · ${etiquetaRues(verificacion)}`,
      })),
      asignaciones: await consulta(
        `select id::text as valor,
                concepto || ' · ' || municipio || ' · ' || estado as etiqueta,
                monto_cop::text as monto
           from asignaciones where workspace_id = $1 order by creado_en desc limit 200`,
      ),
      facturas: await consulta(
        `select id::text as valor,
                numero || ' · ' || estado as etiqueta, monto_cop::text as monto
           from facturas where workspace_id = $1 order by creado_en desc limit 200`,
      ),
      alertas: await consulta(
        `select id::text as valor, nivel || ' · ' || codigo || ' · ' || left(mensaje, 60) as etiqueta
           from alertas where workspace_id = $1 and estado = 'abierta'
          order by creado_en desc limit 200`,
      ),
      compromisos: await consulta(
        `select c.id::text as valor, a.nombre || ' · ' || c.estado as etiqueta, c.monto_cop::text as monto
           from compromisos_presupuesto c
           join actores a on a.id = c.actor_id and a.workspace_id = c.workspace_id
          where c.workspace_id = $1 order by c.creado_en desc limit 200`,
      ),
    };
  });
}

export interface ResumenPublico {
  conReproduccion: boolean;
  intentosBloqueados: number;
  accionesRegistradas: number;
  ultimaAccion: string | null;
}

/** Conteos agregados para la Vista Ciudadana. Sin datos personales. */
export async function leerResumenPublico(
  workspaceId: string,
): Promise<ResumenPublico> {
  return conLectura(async (tx) => {
    const fila = await tx.query<{
      reproduccion: boolean;
      bloqueados: string;
      total: string;
      ultima: Date | null;
    }>(
      `select count(*) filter (where decision = 'bloqueado')::text as bloqueados,
              count(*)::text as total,
              max(creado_en) as ultima,
              exists (select 1 from reproduccion_contratos where workspace_id = $1) as reproduccion
         from spine_events where workspace_id = $1`,
      [workspaceId],
    );
    const resumen = fila.rows[0];
    return {
      conReproduccion: resumen.reproduccion,
      intentosBloqueados: Number(resumen.bloqueados),
      accionesRegistradas: Number(resumen.total),
      ultimaAccion: resumen.ultima ? resumen.ultima.toISOString() : null,
    };
  });
}

export interface NotaAgente {
  eventoId: string;
  resumen: string;
  referencias: string[];
  creadoEn: string;
}

/** Notas del agente que se muestran en la Mesa. */
export const NOTAS_AGENTE_EN_MESA = 5;

/**
 * Las últimas notas `agente.nota` del espacio de trabajo, de la más reciente a
 * la más antigua. Usa el mismo filtro que `ultimaNotaAgente` de
 * `GET /api/lecturas/alertas`: un intento bloqueado no es una nota del agente.
 * El espacio de trabajo viene de la sesión del servidor, nunca de la solicitud.
 */
export async function leerNotasAgente(
  workspaceId: string,
  limite = NOTAS_AGENTE_EN_MESA,
): Promise<NotaAgente[]> {
  return conLectura((tx) => leerNotasAgenteEn(tx, workspaceId, limite));
}

export async function leerNotasAgenteEn(
  tx: Tx,
  workspaceId: string,
  limite: number,
): Promise<NotaAgente[]> {
  const filas = await tx.query<{
    id: string;
    payload: Record<string, unknown> | null;
    creado_en: Date | string;
  }>(
    `select id, payload, creado_en
         from spine_events
        where workspace_id = $1
          and action_id = 'agente.nota'
          and decision <> 'bloqueado'
        order by seq desc
        limit $2`,
    [workspaceId, limite],
  );
  return filas.rows.map((fila) => ({
    eventoId: fila.id,
    resumen:
      typeof fila.payload?.resumen === "string" ? fila.payload.resumen : "",
    referencias: Array.isArray(fila.payload?.referencias)
      ? fila.payload.referencias.filter(
          (item): item is string => typeof item === "string",
        )
      : [],
    creadoEn: new Date(fila.creado_en).toISOString(),
  }));
}
