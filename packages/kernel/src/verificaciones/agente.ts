import { esPersonaJuridica, nitValido } from "@control-vivo/ontology";
import type { Tx } from "../db";
import type { Comprobante } from "./consulta";

interface Proveedor {
  id: string;
  nit: string;
  verificacion: unknown;
  reproducida: boolean;
}

// La reproducción v1 solo inscribe personas jurídicas del corte SECOP/RUES,
// pero sus primeras inscripciones guardaron tipoPersona nulo. Exigimos la
// identidad del importador, el evento y su llave estable en el mismo espacio.
export async function proveedoresVerificables(
  tx: Tx,
  workspaceId: string,
  proveedorId?: string,
) {
  const { rows } = await tx.query<Proveedor>(
    `
    select p.id,p.nit,p.verificacion,exists (
      select 1 from idempotency_keys k
      join spine_events e on e.workspace_id=k.workspace_id and e.id::text=k.resultado->>'eventoId'
      where k.workspace_id=p.workspace_id and k.key='reproduccion:v1:proveedor:' || p.nit
        and k.action_id='proveedor.inscribir' and e.action_id=k.action_id
        and e.usuario_id='reproduccion-coordinador' and e.rol='coordinador'
        and e.decision <> 'bloqueado' and e.payload->>'nit'=p.nit
        and e.resultado->'datos'->>'proveedorId'=p.id::text
    ) as reproducida
    from proveedores p where p.workspace_id=$1 and ($2::uuid is null or p.id=$2)
  `,
    [workspaceId, proveedorId ?? null],
  );
  return rows.filter(juridicaVerificable);
}

export function juridicaVerificable(p: Proveedor) {
  if (!/^[89]\d{8}-\d$/.test(p.nit) || !nitValido(p.nit)) return false;
  let verificacion = p.verificacion;
  if (
    p.reproducida &&
    verificacion &&
    typeof verificacion === "object" &&
    !Array.isArray(verificacion) &&
    "tipoPersona" in verificacion &&
    verificacion.tipoPersona === null
  ) {
    verificacion = { ...verificacion, tipoPersona: "juridica" };
  }
  return esPersonaJuridica({
    clase: "proveedor",
    id: p.id,
    nombre: "",
    verificacion,
  });
}

export function publicarComprobante(c: Comprobante) {
  const { fuente, origen, estado, solicitadoEn, cache, datos } = c;
  return {
    fuente,
    origen,
    estado,
    solicitadoEn: new Date(solicitadoEn).toISOString(),
    cache,
    ...(datos.motivo ? { motivo: datos.motivo } : {}),
    ...(fuente === "rues" && datos.estadoRues
      ? {
          matriculaActiva:
            datos.estadoRues.toUpperCase() === "ACTIVA" &&
            !datos.fechaCancelacion,
        }
      : {}),
    ...(typeof datos.antecedentes === "boolean"
      ? { antecedentes: datos.antecedentes }
      : {}),
    ...(typeof datos.sanciones === "number"
      ? { sanciones: datos.sanciones }
      : {}),
    ...(typeof datos.emisorCoincide === "boolean"
      ? { emisorCoincide: datos.emisorCoincide }
      : {}),
  };
}

export async function leerVerificacionesAgente(
  tx: Tx,
  workspaceId: string,
  proveedorId: string,
) {
  const [p] = await proveedoresVerificables(tx, workspaceId, proveedorId);
  if (!p) return null;
  const { rows } = await tx.query<Comprobante>(
    `
    select distinct on (fuente) fuente,origen,estado,datos,solicitado_en as "solicitadoEn",true as cache
    from verificaciones_externas where workspace_id=$1 and nit=$2 and origen='croma'
      and estado in ('encontrado','no_encontrado') and solicitado_en > clock_timestamp()-interval '24 hours'
    order by fuente,solicitado_en desc`,
    [workspaceId, p.nit],
  );
  return { proveedorId: p.id, verificaciones: rows.map(publicarComprobante) };
}

// Una fila por proveedor. El nivel pesa primero, luego el número de señales
// y el mayor monto observado. También cuenta la asignación en revisión cuya
// alerta se resolvió pero cuyo contrato sigue en revisión en la reproducción.
export async function leerRondaAgente(tx: Tx, workspaceId: string) {
  const ids = (await proveedoresVerificables(tx, workspaceId)).map((p) => p.id);
  const { rows: candidatos } = await tx.query<{
    proveedorId: string;
    alertaId: string | null;
  }>(
    `
    with señales as (
      select coalesce(a.datos->>'proveedorId',asig.proveedor_id::text,
               case when e.action_id in ('asignacion.crear','proveedor.verificar','proveedor.resolver')
                 then e.payload->>'proveedorId' end) as proveedor,
             a.id,case a.nivel when 'bloqueo' then 3 when 'revision' then 2 else 1 end as nivel,
             coalesce(asig.monto_cop,case when e.action_id='asignacion.crear' and e.payload->>'montoCop' ~ '^[0-9]+$'
               then (e.payload->>'montoCop')::numeric end,0) as monto
      from alertas a
      left join spine_events e on e.workspace_id=a.workspace_id and e.id=a.evento_id
      left join facturas f on f.workspace_id=a.workspace_id
        and f.id::text=coalesce(a.datos->>'facturaId',e.payload->>'facturaId')
      left join asignaciones asig on asig.workspace_id=a.workspace_id
        and asig.id::text=coalesce(f.asignacion_id::text,a.datos->>'asignacionId',e.payload->>'asignacionId')
      where a.workspace_id=$1 and a.estado='abierta' and a.codigo not in ('AGENTE_MENSAJE','AGENTE_NOTA')
      union all
      select e.payload->>'proveedorId',null::uuid,2,r.valor_cop
      from reproduccion_contratos r
      join idempotency_keys k on k.workspace_id=r.workspace_id and k.key='reproduccion:v1:asignacion:' || r.contrato_id
      join spine_events e on e.workspace_id=r.workspace_id and e.id::text=k.resultado->>'eventoId'
      where r.workspace_id=$1 and r.decision='revision' and e.action_id='asignacion.crear'
    )
    select p.id as "proveedorId",
      (array_agg(s.id order by s.nivel desc,s.monto desc,s.id) filter (where s.id is not null))[1] as "alertaId"
    from proveedores p join señales s on s.proveedor=p.id::text
    where p.workspace_id=$1 and p.id=any($2::uuid[])
      and not exists (select 1 from verificaciones_externas v
        where v.workspace_id=p.workspace_id and v.nit=p.nit and v.origen='croma'
          and v.solicitado_en>clock_timestamp()-interval '24 hours')
    group by p.id order by max(s.nivel) desc,count(s.id) desc,max(s.monto) desc,p.id limit 5`,
    [workspaceId, ids],
  );
  const { rows } = await tx.query<{ fuente: string; disponibles: number }>(`
    select fuente,count(*)::int as disponibles from cupos_croma
    where fuente in ('rues','procuraduria','secop_sanciones')
      and (usado_en is null or usado_en<=clock_timestamp()-interval '24 hours')
    group by fuente`);
  return {
    candidatos,
    cupos: Object.fromEntries(rows.map((r) => [r.fuente, r.disponibles])),
  };
}
