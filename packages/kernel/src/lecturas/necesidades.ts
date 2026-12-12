import { conLectura } from "../db";

export interface CoberturaNecesidad {
  necesidadId: string;
  municipioCodigo: string;
  municipio: string;
  concepto: string;
  unidad: string;
  prioridad: number;
  cantidadNecesaria: string;
  cantidadCubierta: string;
  cantidadFaltante: string;
  actores: { actorId: string; nombre: string; cantidad: string }[];
  sobrecobertura: boolean;
  variosActores: boolean;
  posibleDuplicado: boolean;
}

export interface AsignacionSinCobertura {
  asignacionId: string;
  municipio: string;
  concepto: string;
  cantidad: string | null;
  unidad: string | null;
  actorId: string;
  actor: string;
}

/** Mientras las asignaciones usen texto libre, una necesidad sin otra homónima
 * registrada puede sumar compras de un municipio del mismo nombre. */
export interface CoberturaPorMunicipio {
  necesidades: CoberturaNecesidad[];
  asignacionesSinNecesidad: AsignacionSinCobertura[];
  /** Falta una cantidad válida, no coincide la unidad o hay municipios homónimos. */
  sinCuantificar: AsignacionSinCobertura[];
}

/**
 * Cobertura de compras previstas, no de entregas. Cada asignación vigente cuenta
 * una vez por su cantidad total. Una sola consulta da la misma instantánea a
 * las necesidades y a las excepciones. Solo salen decimales en texto.
 */
export function coberturaPorMunicipio(
  workspaceId: string,
): Promise<CoberturaPorMunicipio> {
  return conLectura(async (tx) => {
    const { rows } = await tx.query<CoberturaPorMunicipio>(
      `
      with vigentes as (
        select id, municipio_codigo, municipio, concepto, unidad, cantidad, prioridad,
               clave_necesidad(municipio) as lugar, clave_necesidad(concepto) as bien,
               clave_necesidad(unidad) as medida
          from necesidades where workspace_id = $1 and estado = 'vigente'
      ), univocas as (
        -- Las asignaciones aún no tienen DIVIPOLA. No atribuir la misma compra a dos municipios.
        select lugar, bien, medida, (array_agg(id))[1] as id
          from vigentes group by lugar, bien, medida having count(*) = 1
      ), compras as (
        select a.id as "asignacionId", a.municipio, a.concepto, a.unidad,
               case when a.cantidad > 0 and a.cantidad < 'Infinity'::numeric then a.cantidad end as cantidad,
               a.actor_id as "actorId", e.nombre as actor,
               clave_necesidad(a.municipio) as lugar, clave_necesidad(a.concepto) as bien,
               clave_necesidad(a.unidad) as medida
          from asignaciones a join actores e on e.workspace_id = a.workspace_id and e.id = a.actor_id
         where a.workspace_id = $1 and a.estado in ('apartada', 'contratada', 'pagada')
      ), cruce as (
        select c.*, n.id as necesidad_id
          from compras c left join univocas n using (lugar, bien, medida)
      ), por_actor as (
        select necesidad_id, "actorId", actor, sum(cantidad) as cubierta
          from cruce where necesidad_id is not null and cantidad is not null
         group by necesidad_id, "actorId", actor
      ), totales as (
        select necesidad_id, sum(cubierta) as cubierta, count(*) > 1 as varios,
               jsonb_agg(jsonb_build_object('actorId', "actorId", 'nombre', actor,
                         'cantidad', cubierta::text) order by actor, "actorId") as actores
          from por_actor group by necesidad_id
      ), cobertura as (
        select n.id as "necesidadId", n.municipio_codigo as "municipioCodigo",
               n.municipio, n.concepto, n.unidad, n.prioridad,
               n.cantidad::text as "cantidadNecesaria",
               coalesce(t.cubierta, 0.000)::text as "cantidadCubierta",
               greatest(n.cantidad - coalesce(t.cubierta, 0), 0.000)::text as "cantidadFaltante",
               coalesce(t.actores, '[]') as actores,
               coalesce(t.cubierta > n.cantidad, false) as sobrecobertura,
               coalesce(t.varios, false) as "variosActores",
               coalesce(t.varios or t.cubierta > n.cantidad, false) as "posibleDuplicado"
          from vigentes n left join totales t on t.necesidad_id = n.id
      ), excepciones as (
        select "asignacionId", municipio, concepto, cantidad::text, unidad, "actorId", actor,
               exists (select 1 from vigentes n where n.lugar = c.lugar and n.bien = c.bien) as conocida
          from cruce c
         where necesidad_id is null or cantidad is null
      )
      select (select coalesce(jsonb_agg(n order by clave_necesidad(municipio), "municipioCodigo", prioridad, concepto, unidad), '[]')
                from cobertura n) as necesidades,
             coalesce(jsonb_agg(to_jsonb(e) - 'conocida' order by municipio, concepto, "asignacionId")
               filter (where not conocida), '[]') as "asignacionesSinNecesidad",
             coalesce(jsonb_agg(to_jsonb(e) - 'conocida' order by municipio, concepto, "asignacionId")
               filter (where conocida), '[]') as "sinCuantificar"
        from excepciones e`,
      [workspaceId],
    );
    return rows[0];
  });
}
