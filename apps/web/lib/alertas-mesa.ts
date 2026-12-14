import { conLectura } from "@control-vivo/kernel";

/**
 * La reproducción guarda el ID de SECOP en la llave de cada intento, incluso
 * si se bloquea y no nace una asignación. Inscribe una sola vez al proveedor,
 * al procesar su primer contrato evaluable (scripts/datos/reproducir.ts).
 * Las facturas y pagos SECOP llevan `contratoId` en su carga y datos.
 */
export async function expedientesDeAlertas(
  workspaceId: string,
  soloAbiertas = true,
) {
  return conLectura(async (tx) => {
    const { rows } = await tx.query<{ alerta: string; contrato: string }>(
      `with intentos as (
         select e.id, e.seq, e.payload->>'proveedorId' as proveedor, r.contrato_id
           from reproduccion_contratos r
           join idempotency_keys k on k.workspace_id = r.workspace_id
             and k.key = 'reproduccion:v1:asignacion:' || r.contrato_id
           join spine_events e on e.workspace_id = k.workspace_id
             and e.id::text = k.resultado->>'eventoId'
          where r.workspace_id = $1 and e.action_id = 'asignacion.crear'
       ),
       asignadas as (
         select distinct on (a.id) a.id as alerta, i.contrato_id as contrato
           from alertas a
           join spine_events origen on origen.workspace_id = a.workspace_id
             and origen.id = a.evento_id
           join intentos i on i.id = a.evento_id or (
             origen.action_id = 'proveedor.inscribir'
             and i.proveedor = a.datos->>'proveedorId' and i.seq > origen.seq
           )
          where a.workspace_id = $1 and (not $2::boolean or a.estado = 'abierta')
          order by a.id, i.seq
       ),
       secop as (
         select a.id as alerta,
                coalesce(origen.payload->>'contratoId', a.datos->>'contratoId') as contrato
           from alertas a
           join spine_events origen on origen.workspace_id = a.workspace_id
             and origen.id = a.evento_id
           join reproduccion_contratos r on r.workspace_id = a.workspace_id
             and r.contrato_id = coalesce(origen.payload->>'contratoId', a.datos->>'contratoId')
          where a.workspace_id = $1 and (not $2::boolean or a.estado = 'abierta')
            and origen.action_id in ('factura.secop', 'pago.secop')
       )
       select alerta, contrato from asignadas
       union all
       select alerta, contrato from secop`,
      [workspaceId, soloAbiertas],
    );
    return new Map(rows.map((r) => [r.alerta, r.contrato]));
  });
}
