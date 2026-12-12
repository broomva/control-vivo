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
 */
import type { Decision, TipoActor } from "@control-vivo/ontology";
import { conLectura } from "../db";

export interface ConstanciaCompromiso {
  compromisoId: string;
  montoCop: string;
  soporte: string;
  estado: "vigente" | "retirado";
  creadoEn: string;
  retiradoEn: string | null;
}

export interface ConstanciaAsignacion {
  asignacionId: string;
  rubroCodigo: string;
  rubroNombre: string;
  municipio: string;
  concepto: string;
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

export function leerConstancia(
  workspaceId: string,
  actorId: string,
): Promise<LecturaConstancia | undefined> {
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
        where a.workspace_id::text = $1 and a.id::text = $2`,
      [workspaceId, actorId],
    );
    const fila = actor.rows[0];
    if (!fila) {
      return undefined;
    }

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
        where workspace_id = $1 and actor_id = $2
        order by creado_en, id`,
      [fila.workspace_id, fila.actor_id],
    );

    const asignaciones = await tx.query<{
      id: string;
      rubro_codigo: string;
      rubro_nombre: string;
      municipio: string;
      concepto: string;
      estado: "apartada" | "contratada" | "pagada";
      monto_cop: string;
      pagado_cop: string;
      facturado_cop: string;
      en_revision_cop: string;
      recibida_mil: string | null;
      esperada_mil: string | null;
    }>(
      `select a.id::text as id, r.codigo as rubro_codigo, r.nombre as rubro_nombre,
              a.municipio, a.concepto, a.estado, a.monto_cop::text, a.pagado_cop::text,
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
        where a.workspace_id = $1 and a.actor_id = $2 and a.estado <> 'anulada'
        order by a.creado_en, a.id`,
      [fila.workspace_id, fila.actor_id],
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
         select id::text as id from asignaciones where workspace_id = $1 and actor_id = $2
       ), comp as (
         select id::text as id from compromisos_presupuesto where workspace_id = $1 and actor_id = $2
       ), fac as (
         select id::text as id, asignacion_id::text as asignacion_id from facturas
          where workspace_id = $1 and asignacion_id::text in (select id from asig)
       ), ligados as (
         select e.*,
                coalesce(e.payload->>'asignacionId', e.resultado->'datos'->>'asignacionId',
                         (select fac.asignacion_id from fac where fac.id = e.payload->>'facturaId')) as asignacion_id,
                coalesce(e.payload->>'compromisoId', e.resultado->'datos'->>'compromisoId') as compromiso_id
           from spine_events e where e.workspace_id = $1
       )
       select seq::text as seq, id::text as id, action_id, decision, creado_en, hash,
              case when asignacion_id in (select id from asig) then asignacion_id end as asignacion_id,
              case when compromiso_id in (select id from comp) then compromiso_id end as compromiso_id
         from ligados
        where asignacion_id in (select id from asig)
           or compromiso_id in (select id from comp)
           or (action_id = 'actor.registrar' and resultado->'datos'->>'actorId' = $2::text)
           or (action_id in ('asignacion.crear', 'presupuesto.comprometer')
               and payload->>'actorId' = $2::text)
        order by ligados.seq`,
      [fila.workspace_id, fila.actor_id],
    );

    const filasAsignacion: ConstanciaAsignacion[] = asignaciones.rows.map(
      (a) => {
        const monto = BigInt(a.monto_cop);
        const esperada = a.esperada_mil ? BigInt(a.esperada_mil) : 0n;
        const recibida = a.recibida_mil ? BigInt(a.recibida_mil) : 0n;
        const proporcional = esperada > 0n ? (monto * recibida) / esperada : 0n;
        return {
          asignacionId: a.id,
          rubroCodigo: a.rubro_codigo,
          rubroNombre: a.rubro_nombre,
          municipio: a.municipio,
          concepto: a.concepto,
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
