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
 * Solo cuenta lo validado: "facturado" y "en revisión" usan los predicados
 * compartidos de `./facturado` (los mismos del tablero y del flujo).
 * Las asignaciones `anulada` no se leen.
 *
 * Identidad: toda comparación de ids es `uuid = uuid`.
 *
 * El detalle de asignaciones se lee solo si se pide (el seguimiento); la
 * constancia solo necesita saber si hay alguna viva.
 */
import { partePublica, type TipoActor } from "@control-vivo/ontology";
import { conLectura } from "../db";
import { facturaCuentaComoFacturada, facturaEnRevision } from "./facturado";

export interface ConstanciaCompromiso {
  compromisoId: string;
  montoCop: string;
  /** Texto libre del soporte: NO se publica; solo sirve para su referencia. */
  soporte: string;
  estado: "vigente" | "retirado";
  creadoEn: string;
}

export interface ConstanciaAsignacion {
  rubroId: string;
  rubroCodigo: string;
  /** Texto libre: lo público solo publica nombres del catálogo DIVIPOLA. */
  municipio: string;
  proveedorId: string;
  proveedorNombre: string;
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
  actor: { actorId: string; nombre: string; tipo: TipoActor };
  compromisos: ConstanciaCompromiso[];
  /** Cuántas asignaciones vivas (no anuladas) hay a su nombre. */
  asignacionesVivas: number;
  /** El detalle de esas asignaciones, solo si se pidió. */
  asignaciones?: ConstanciaAsignacion[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function leerConstancia(
  workspaceId: string,
  actorId: string,
  { conAsignaciones = false }: { conAsignaciones?: boolean } = {},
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
      workspace_id: string;
      workspace_nombre: string;
    }>(
      `select a.id::text as actor_id, a.nombre, a.tipo,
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

    const vivas = await tx.query<{ n: number }>(
      `select count(*)::int as n from asignaciones
        where workspace_id = $1::uuid and actor_id = $2::uuid and estado <> 'anulada'`,
      ids,
    );
    if (!conAsignaciones) {
      return lectura(fila, compromisos.rows, vivas.rows[0].n);
    }

    const asignaciones = await tx.query<{
      rubro_id: string;
      rubro_codigo: string;
      municipio: string;
      proveedor_id: string;
      razon_social: string;
      verificacion: unknown;
      estado: "apartada" | "contratada" | "pagada";
      monto_cop: string;
      pagado_cop: string;
      facturado_cop: string;
      en_revision_cop: string;
      recibida_mil: string | null;
      esperada_mil: string | null;
    }>(
      `select r.id::text as rubro_id, r.codigo as rubro_codigo,
              a.municipio, a.proveedor_id::text as proveedor_id, p.razon_social, p.verificacion,
              a.estado, a.monto_cop::text, a.pagado_cop::text,
              (select coalesce(sum(f.monto_cop), 0)::text from facturas f
                where f.workspace_id = a.workspace_id and f.asignacion_id = a.id
                  and ${facturaCuentaComoFacturada("f", "a")}) as facturado_cop,
              (select coalesce(sum(f.monto_cop), 0)::text from facturas f
                where f.workspace_id = a.workspace_id and f.asignacion_id = a.id
                  and ${facturaEnRevision("f", "a")}) as en_revision_cop,
              (select (sum(c.cantidad_recibida) * 1000)::bigint::text from recibidos c
                where c.workspace_id = a.workspace_id and c.asignacion_id = a.id) as recibida_mil,
              (select (max(c.cantidad_esperada) * 1000)::bigint::text from recibidos c
                where c.workspace_id = a.workspace_id and c.asignacion_id = a.id) as esperada_mil
         from asignaciones a
         join proveedores p on p.id = a.proveedor_id and p.workspace_id = a.workspace_id
         join rubros r on r.id = a.rubro_id and r.workspace_id = a.workspace_id
        where a.workspace_id = $1::uuid and a.actor_id = $2::uuid and a.estado <> 'anulada'
        order by a.creado_en, a.id`,
      ids,
    );

    return {
      ...lectura(fila, compromisos.rows, vivas.rows[0].n),
      asignaciones: asignaciones.rows.map((a) => {
        const monto = BigInt(a.monto_cop);
        const esperada = a.esperada_mil ? BigInt(a.esperada_mil) : 0n;
        const recibida = a.recibida_mil ? BigInt(a.recibida_mil) : 0n;
        const proporcional = esperada > 0n ? (monto * recibida) / esperada : 0n;
        return {
          rubroId: a.rubro_id,
          rubroCodigo: a.rubro_codigo,
          municipio: a.municipio,
          proveedorId: a.proveedor_id,
          proveedorNombre: partePublica({
            clase: "proveedor",
            id: a.proveedor_id,
            nombre: a.razon_social,
            verificacion: a.verificacion,
          }).nombre,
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

function lectura(
  fila: {
    actor_id: string;
    nombre: string;
    tipo: TipoActor;
    workspace_id: string;
    workspace_nombre: string;
  },
  compromisos: {
    id: string;
    monto_cop: string;
    soporte: string;
    estado: "vigente" | "retirado";
    creado_en: Date;
  }[],
  asignacionesVivas: number,
): LecturaConstancia {
  return {
    workspace: { id: fila.workspace_id, nombre: fila.workspace_nombre },
    actor: { actorId: fila.actor_id, nombre: fila.nombre, tipo: fila.tipo },
    compromisos: compromisos.map((c) => ({
      compromisoId: c.id,
      montoCop: c.monto_cop,
      soporte: c.soporte,
      estado: c.estado,
      creadoEn: c.creado_en.toISOString(),
    })),
    asignacionesVivas,
  };
}
