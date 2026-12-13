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
