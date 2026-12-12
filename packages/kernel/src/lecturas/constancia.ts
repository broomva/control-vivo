/**
 * Lectura del aporte de un actor: sus compromisos y las asignaciones a su
 * nombre. Solo tablas con autoridad (`compromisos_presupuesto`,
 * `asignaciones`, `facturas`, `recibidos`), en una sola foto de solo lectura.
 * No lee `spine_events` ni verificaciones externas: lo publicado no se
 * atribuye por campos de un payload.
 *
 * La bolsa es común: el cupo de un rubro sale del total de todos los actores.
 * Una asignación queda a nombre de un actor, pero el modelo no dice qué
 * compromiso (ni qué peso) la financió.
 *
 * Solo cuenta lo validado: "facturado" son las facturas `registrada` o
 * `pagada` de asignaciones vivas (no `anulada`); las `en_revision` van aparte.
 * Las asignaciones `anulada` no se leen.
 *
 * Identidad: toda comparación de ids es `uuid = uuid`.
 */
import type { TipoActor } from "@control-vivo/ontology";
import { conLectura } from "../db";

export interface ConstanciaCompromiso {
  compromisoId: string;
  montoCop: string;
  /** Texto libre del soporte: NO se publica; solo sirve para su referencia. */
  soporte: string;
  estado: "vigente" | "retirado";
  creadoEn: string;
}

export interface ConstanciaAsignacion {
  asignacionId: string;
  rubroId: string;
  rubroCodigo: string;
  /** Texto libre: lo público solo publica nombres del catálogo DIVIPOLA. */
  municipio: string;
  proveedorId: string;
  estado: "apartada" | "contratada" | "pagada";
  asignadoCop: string;
  /** Facturas `registrada` o `pagada`: las únicas que cuentan como facturado. */
  facturadoCop: string;
  /** Facturas retenidas en revisión: no cuentan como facturado. */
  enRevisionCop: string;
  /** La proporción del monto con recibido registrado por el receptor. */
  recibidoCop: string;
  pagadoCop: string;
}

export interface LecturaConstancia {
  workspace: { id: string; nombre: string };
  actor: {
    actorId: string;
    nombre: string;
    tipo: TipoActor;
    /** Solo para decidir si es persona jurídica; no se publica. */
    nit: string;
  };
  compromisos: ConstanciaCompromiso[];
  /** Asignaciones vivas (no anuladas) a su nombre. */
  asignaciones: ConstanciaAsignacion[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function leerConstancia(
  workspaceId: string,
  actorId: string,
): Promise<LecturaConstancia | undefined> {
  if (!UUID.test(workspaceId) || !UUID.test(actorId)) {
    return Promise.resolve(undefined);
  }
  return conLectura(async (tx) => {
    await tx.query(
      "set transaction isolation level repeatable read, read only",
    );
    const actor = await tx.query<{
      actor_id: string;
      nombre: string;
      tipo: TipoActor;
      nit: string;
      workspace_id: string;
      workspace_nombre: string;
    }>(
      `select a.id::text as actor_id, a.nombre, a.tipo, a.nit,
              w.id::text as workspace_id, w.nombre as workspace_nombre
         from actores a join workspaces w on w.id = a.workspace_id
        where a.workspace_id = $1::uuid and a.id = $2::uuid`,
      [workspaceId, actorId],
    );
    const fila = actor.rows[0];
    if (!fila) {
      return undefined;
    }
    const ids = [fila.workspace_id, fila.actor_id];

    const compromisos = await tx.query<{
      id: string;
      monto_cop: string;
      soporte: string;
      estado: "vigente" | "retirado";
      creado_en: Date;
    }>(
      `select id::text as id, monto_cop::text, soporte, estado, creado_en
         from compromisos_presupuesto
        where workspace_id = $1::uuid and actor_id = $2::uuid
        order by creado_en, id`,
      ids,
    );

    const asignaciones = await tx.query<{
      id: string;
      rubro_id: string;
      rubro_codigo: string;
      municipio: string;
      proveedor_id: string;
      estado: "apartada" | "contratada" | "pagada";
      monto_cop: string;
      pagado_cop: string;
      facturado_cop: string;
      en_revision_cop: string;
      recibida_mil: string | null;
      esperada_mil: string | null;
    }>(
      `select a.id::text as id, r.id::text as rubro_id, r.codigo as rubro_codigo,
              a.municipio, a.proveedor_id::text as proveedor_id,
              a.estado, a.monto_cop::text, a.pagado_cop::text,
              (select coalesce(sum(f.monto_cop), 0)::text from facturas f
                where f.workspace_id = a.workspace_id and f.asignacion_id = a.id
                  and f.estado in ('registrada', 'pagada')) as facturado_cop,
              (select coalesce(sum(f.monto_cop), 0)::text from facturas f
                where f.workspace_id = a.workspace_id and f.asignacion_id = a.id
                  and f.estado = 'en_revision') as en_revision_cop,
              (select (sum(c.cantidad_recibida) * 1000)::bigint::text from recibidos c
                where c.workspace_id = a.workspace_id and c.asignacion_id = a.id) as recibida_mil,
              (select (max(c.cantidad_esperada) * 1000)::bigint::text from recibidos c
                where c.workspace_id = a.workspace_id and c.asignacion_id = a.id) as esperada_mil
         from asignaciones a
         join rubros r on r.id = a.rubro_id and r.workspace_id = a.workspace_id
        where a.workspace_id = $1::uuid and a.actor_id = $2::uuid and a.estado <> 'anulada'
        order by a.creado_en, a.id`,
      ids,
    );

    return {
      workspace: { id: fila.workspace_id, nombre: fila.workspace_nombre },
      actor: {
        actorId: fila.actor_id,
        nombre: fila.nombre,
        tipo: fila.tipo,
        nit: fila.nit,
      },
      compromisos: compromisos.rows.map((c) => ({
        compromisoId: c.id,
        montoCop: c.monto_cop,
        soporte: c.soporte,
        estado: c.estado,
        creadoEn: c.creado_en.toISOString(),
      })),
      asignaciones: asignaciones.rows.map((a) => {
        const monto = BigInt(a.monto_cop);
        const esperada = a.esperada_mil ? BigInt(a.esperada_mil) : 0n;
        const recibida = a.recibida_mil ? BigInt(a.recibida_mil) : 0n;
        const proporcional = esperada > 0n ? (monto * recibida) / esperada : 0n;
        return {
          asignacionId: a.id,
          rubroId: a.rubro_id,
          rubroCodigo: a.rubro_codigo,
          municipio: a.municipio,
          proveedorId: a.proveedor_id,
          estado: a.estado,
          asignadoCop: a.monto_cop,
          facturadoCop: a.facturado_cop,
          enRevisionCop: a.en_revision_cop,
          recibidoCop: (proporcional > monto ? monto : proporcional).toString(),
          pagadoCop: a.pagado_cop,
        };
      }),
    };
  });
}
