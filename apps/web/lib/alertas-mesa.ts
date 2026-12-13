import { conLectura } from "@control-vivo/kernel";

/**
 * La reproducción guarda el ID de SECOP en la llave de cada intento, incluso
 * si se bloquea y no nace una asignación. Inscribe una sola vez al proveedor,
 * al procesar su primer contrato evaluable (scripts/datos/reproducir.ts).
 */
export async function expedientesDeAlertas(workspaceId: string) {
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
       )
       select distinct on (a.id) a.id as alerta, i.contrato_id as contrato
         from alertas a
         join spine_events origen on origen.workspace_id = a.workspace_id
           and origen.id = a.evento_id
         join intentos i on i.id = a.evento_id or (
           origen.action_id = 'proveedor.inscribir'
           and i.proveedor = a.datos->>'proveedorId' and i.seq > origen.seq
         )
        where a.workspace_id = $1 and a.estado = 'abierta'
        order by a.id, i.seq`,
      [workspaceId],
    );
    return new Map(rows.map((r) => [r.alerta, r.contrato]));
  });
}
