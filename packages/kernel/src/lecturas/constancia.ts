/**
 * Lectura de la constancia de aporte de un actor: lo que comprometió y qué
 * pasó con el dinero asignado a su nombre. Solo lee; ninguna acción nueva.
 *
 * Cómo se liga un aporte a su destino en el modelo actual: por el actor.
 * `compromisos_presupuesto.actor_id` dice cuánto comprometió cada actor, y
 * `asignaciones.actor_id` dice a nombre de qué actor se apartó cada
 * asignación. El presupuesto es una bolsa común: el cupo de un rubro sale del
 * total de todos los actores. Por eso el modelo NO dice qué compromiso (ni
 * qué peso de qué compromiso) financió cada asignación, y el kernel tampoco
 * impide que lo asignado a nombre de un actor supere lo que ese actor
 * comprometió. La lectura lo reporta (`asignadoSobreLoComprometidoCop`) en
 * vez de esconderlo.
 *
 * Lo que sí garantiza el kernel, por asignación: lo facturado no supera lo
 * asignado (FACTURADO_SUPERA_ASIGNADO), lo pagado no supera lo asignado
 * (columna `pagado_cop <= monto_cop`) y cada pago es la proporción recibida
 * de una factura liberada (SIN_RECIBIDO, FACTURA_NO_LIBERADA).
 *
 * Solo cuenta lo validado: "facturado" son las facturas liberadas o pagadas
 * (`registrada`, `pagada`); las que siguen `en_revision` van aparte y no
 * avanzan nada. "Asignado" son las asignaciones aprobadas (`contratada`,
 * `pagada`); las `apartada` esperan aprobación y van aparte. Las `anulada` no
 * aparecen, pero sus eventos sí (la lectura los trae y no los liga a nada que
 * se muestre).
 *
 * Identidad: toda comparación de ids es `uuid = uuid`. Un id que llega en el
 * JSON de un evento se convierte con `uuidSeguro`; si no tiene forma de UUID
 * no coincide con nada (no rompe la lectura). Así un id escrito en mayúsculas
 * se liga igual que en minúsculas.
 */
import type { Decision, TipoActor } from "@control-vivo/ontology";
import { conLectura } from "../db";

export interface ConstanciaCompromiso {
  compromisoId: string;
  montoCop: string;
  /** Texto libre del soporte: NO se publica; solo sirve para su referencia. */
  soporte: string;
  estado: "vigente" | "retirado";
  creadoEn: string;
  retiradoEn: string | null;
}

export interface ConstanciaAsignacion {
  asignacionId: string;
  rubroId: string;
  rubroCodigo: string;
  /** Texto libre del rubro: lo público usa el vocabulario de la semilla. */
  rubroNombre: string;
  /** Texto libre: lo público solo publica nombres del catálogo DIVIPOLA. */
  municipio: string;
  proveedorId: string;
  estado: "apartada" | "contratada" | "pagada";
  asignadoCop: string;
  /** Facturas liberadas o pagadas: las únicas que cuentan como facturado. */
  facturadoCop: string;
  /** Facturas retenidas en revisión: no cuentan como facturado. */
  enRevisionCop: string;
  /** La proporción del monto con recibido registrado por el receptor. */
  recibidoCop: string;
  pagadoCop: string;
}

export interface ConstanciaEvento {
  seq: string;
  id: string;
  actionId: string;
  decision: Decision;
  creadoEn: string;
  hash: string;
  asignacionId: string | null;
  compromisoId: string | null;
}

/** Verificaciones externas registradas para los proveedores de este aporte. */
export interface ConstanciaVerificacion {
  fuente: string;
  origen: "croma" | "simulado";
  cantidad: number;
}

export interface LecturaConstancia {
  workspace: { id: string; nombre: string };
  actor: {
    actorId: string;
    nombre: string;
    tipo: TipoActor;
    /** Solo para decidir si es persona jurídica; no se publica. */
    nit: string;
    registradoEn: string;
  };
  compromisos: ConstanciaCompromiso[];
  asignaciones: ConstanciaAsignacion[];
  eventos: ConstanciaEvento[];
  verificaciones: ConstanciaVerificacion[];
  totales: {
    comprometidoCop: string;
    retiradoCop: string;
    /** Asignaciones aprobadas (contratadas o pagadas). */
    asignadoCop: string;
    /** Asignaciones apartadas que aún esperan aprobación. */
    pendienteAprobacionCop: string;
    facturadoCop: string;
    enRevisionCop: string;
    recibidoCop: string;
    pagadoCop: string;
    /** Comprometido vigente sin asignación aprobada ni pendiente a su nombre. */
    sinAsignarCop: string;
    /** Lo asignado o pendiente a su nombre por encima de lo que comprometió. */
    asignadoSobreLoComprometidoCop: string;
  };
}

const suma = (valores: string[]) =>
  valores.reduce((total, valor) => total + BigInt(valor), 0n);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** SQL: el texto como uuid si tiene forma de UUID; si no, null (no coincide). */
function uuidSeguro(expresion: string): string {
  return `(case when (${expresion}) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (${expresion})::uuid end)`;
}

export function leerConstancia(
  workspaceId: string,
  actorId: string,
): Promise<LecturaConstancia | undefined> {
  if (!UUID.test(workspaceId) || !UUID.test(actorId)) {
    return Promise.resolve(undefined);
  }
  return conLectura(async (tx) => {
    // Una sola foto: los montos y los eventos cuadran entre sí.
    await tx.query("set transaction isolation level repeatable read");
    const actor = await tx.query<{
      actor_id: string;
      nombre: string;
      tipo: TipoActor;
      nit: string;
      creado_en: Date;
      workspace_id: string;
      workspace_nombre: string;
    }>(
      `select a.id::text as actor_id, a.nombre, a.tipo, a.nit, a.creado_en,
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
      retirado_en: Date | null;
    }>(
      `select id::text as id, monto_cop::text, soporte, estado, creado_en, retirado_en
         from compromisos_presupuesto
        where workspace_id = $1::uuid and actor_id = $2::uuid
        order by creado_en, id`,
      ids,
    );

    const asignaciones = await tx.query<{
      id: string;
      rubro_id: string;
      rubro_codigo: string;
      rubro_nombre: string;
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
              r.nombre as rubro_nombre, a.municipio, a.proveedor_id::text as proveedor_id,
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

    const eventos = await tx.query<{
      seq: string;
      id: string;
      action_id: string;
      decision: Decision;
      creado_en: Date;
      hash: string;
      asignacion_id: string | null;
      compromiso_id: string | null;
    }>(
      `with asig as (
         select id from asignaciones where workspace_id = $1::uuid and actor_id = $2::uuid
       ), comp as (
         select id from compromisos_presupuesto where workspace_id = $1::uuid and actor_id = $2::uuid
       ), fac as (
         select id, asignacion_id from facturas
          where workspace_id = $1::uuid and asignacion_id in (select id from asig)
       ), ligados as (
         select e.seq, e.id, e.action_id, e.decision, e.creado_en, e.hash,
                coalesce(${uuidSeguro("e.payload->>'asignacionId'")},
                         ${uuidSeguro("e.resultado->'datos'->>'asignacionId'")},
                         (select fac.asignacion_id from fac
                           where fac.id = ${uuidSeguro("e.payload->>'facturaId'")})) as asignacion_id,
                coalesce(${uuidSeguro("e.payload->>'compromisoId'")},
                         ${uuidSeguro("e.resultado->'datos'->>'compromisoId'")}) as compromiso_id,
                ${uuidSeguro("e.payload->>'actorId'")} as actor_en_payload,
                ${uuidSeguro("e.resultado->'datos'->>'actorId'")} as actor_en_resultado
           from spine_events e where e.workspace_id = $1::uuid
       )
       select seq::text as seq, id::text as id, action_id, decision, creado_en, hash,
              case when asignacion_id in (select id from asig) then asignacion_id::text end as asignacion_id,
              case when compromiso_id in (select id from comp) then compromiso_id::text end as compromiso_id
         from ligados
        where asignacion_id in (select id from asig)
           or compromiso_id in (select id from comp)
           or (action_id = 'actor.registrar' and actor_en_resultado = $2::uuid)
           or (action_id in ('asignacion.crear', 'presupuesto.comprometer')
               and actor_en_payload = $2::uuid)
        order by ligados.seq`,
      ids,
    );

    // Origen registrado de cada verificación de los proveedores de este aporte.
    const verificaciones = await tx.query<{
      fuente: string;
      origen: "croma" | "simulado";
      cantidad: number;
    }>(
      `select v.fuente, v.origen, count(*)::int as cantidad
         from verificaciones_externas v
        where v.workspace_id = $1::uuid
          and v.nit in (select p.nit from proveedores p
                         where p.workspace_id = $1::uuid
                           and p.id in (select a.proveedor_id from asignaciones a
                                         where a.workspace_id = $1::uuid and a.actor_id = $2::uuid))
        group by v.fuente, v.origen
        order by v.fuente, v.origen`,
      ids,
    );

    const filasAsignacion: ConstanciaAsignacion[] = asignaciones.rows.map(
      (a) => {
        const monto = BigInt(a.monto_cop);
        const esperada = a.esperada_mil ? BigInt(a.esperada_mil) : 0n;
        const recibida = a.recibida_mil ? BigInt(a.recibida_mil) : 0n;
        const proporcional = esperada > 0n ? (monto * recibida) / esperada : 0n;
        return {
          asignacionId: a.id,
          rubroId: a.rubro_id,
          rubroCodigo: a.rubro_codigo,
          rubroNombre: a.rubro_nombre,
          municipio: a.municipio,
          proveedorId: a.proveedor_id,
          estado: a.estado,
          asignadoCop: a.monto_cop,
          facturadoCop: a.facturado_cop,
          enRevisionCop: a.en_revision_cop,
          recibidoCop: (proporcional > monto ? monto : proporcional).toString(),
          pagadoCop: a.pagado_cop,
        };
      },
    );

    const vigentes = compromisos.rows.filter((c) => c.estado === "vigente");
    const comprometido = suma(vigentes.map((c) => c.monto_cop));
    const aprobadas = filasAsignacion.filter((a) => a.estado !== "apartada");
    const asignado = suma(aprobadas.map((a) => a.asignadoCop));
    const pendiente = suma(
      filasAsignacion
        .filter((a) => a.estado === "apartada")
        .map((a) => a.asignadoCop),
    );
    const destinado = asignado + pendiente;
    return {
      workspace: { id: fila.workspace_id, nombre: fila.workspace_nombre },
      actor: {
        actorId: fila.actor_id,
        nombre: fila.nombre,
        tipo: fila.tipo,
        nit: fila.nit,
        registradoEn: fila.creado_en.toISOString(),
      },
      compromisos: compromisos.rows.map((c) => ({
        compromisoId: c.id,
        montoCop: c.monto_cop,
        soporte: c.soporte,
        estado: c.estado,
        creadoEn: c.creado_en.toISOString(),
        retiradoEn: c.retirado_en ? c.retirado_en.toISOString() : null,
      })),
      asignaciones: filasAsignacion,
      eventos: eventos.rows.map((e) => ({
        seq: e.seq,
        id: e.id,
        actionId: e.action_id,
        decision: e.decision,
        creadoEn: e.creado_en.toISOString(),
        hash: e.hash,
        asignacionId: e.asignacion_id,
        compromisoId: e.compromiso_id,
      })),
      verificaciones: verificaciones.rows,
      totales: {
        comprometidoCop: comprometido.toString(),
        retiradoCop: suma(
          compromisos.rows
            .filter((c) => c.estado === "retirado")
            .map((c) => c.monto_cop),
        ).toString(),
        asignadoCop: asignado.toString(),
        pendienteAprobacionCop: pendiente.toString(),
        facturadoCop: suma(aprobadas.map((a) => a.facturadoCop)).toString(),
        enRevisionCop: suma(aprobadas.map((a) => a.enRevisionCop)).toString(),
        recibidoCop: suma(aprobadas.map((a) => a.recibidoCop)).toString(),
        pagadoCop: suma(aprobadas.map((a) => a.pagadoCop)).toString(),
        sinAsignarCop: (comprometido > destinado
          ? comprometido - destinado
          : 0n
        ).toString(),
        asignadoSobreLoComprometidoCop: (destinado > comprometido
          ? destinado - comprometido
          : 0n
        ).toString(),
      },
    };
  });
}
