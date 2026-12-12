import type { TipoActor } from "@control-vivo/ontology";
import { conLectura } from "../db";

export function listarActores(workspaceId: string) {
  return conLectura(async (tx) => {
    const filas = await tx.query<{
      actorId: string;
      nombre: string;
      tipo: TipoActor;
      nit: string;
    }>(
      `select id as "actorId", nombre, tipo, nit from actores where workspace_id = $1 order by nombre,id`,
      [workspaceId],
    );
    return filas.rows;
  });
}

export function listarCompromisos(workspaceId: string) {
  return conLectura(async (tx) => {
    const filas = await tx.query<{
      compromisoId: string;
      actorId: string;
      montoCop: string;
      soporte: string;
      estado: "vigente" | "retirado";
      creadoEn: Date;
      retiradoEn: Date | null;
    }>(
      `select id as "compromisoId", actor_id as "actorId", monto_cop as "montoCop", soporte,
              estado, creado_en as "creadoEn", retirado_en as "retiradoEn"
         from compromisos_presupuesto where workspace_id = $1 order by creado_en desc,id`,
      [workspaceId],
    );
    return filas.rows;
  });
}

export function listarCambiosTope(workspaceId: string) {
  return conLectura(async (tx) => {
    const filas = await tx.query<{
      cambioId: string;
      rubroId: string;
      bpsAntes: number;
      bpsDespues: number;
      motivo: string;
      usuarioId: string;
      creadoEn: Date;
    }>(
      `select id as "cambioId", rubro_id as "rubroId", bps_antes as "bpsAntes", bps_despues as "bpsDespues",
              motivo, usuario_id as "usuarioId", creado_en as "creadoEn"
         from cambios_tope where workspace_id = $1 order by creado_en desc,id`,
      [workspaceId],
    );
    return filas.rows;
  });
}

export function listarAsignaciones(workspaceId: string) {
  return conLectura(async (tx) => {
    const filas = await tx.query<{
      asignacionId: string;
      rubroId: string;
      actorId: string;
      proveedorId: string;
      concepto: string;
      municipio: string;
      cantidad: string | null;
      unidad: string | null;
      precioUnitarioCop: string | null;
      montoCop: string;
      pagadoCop: string;
      estado: "apartada" | "contratada" | "pagada" | "anulada";
      solicitadaPor: string;
      aprobadaPor: string | null;
      creadoEn: Date;
    }>(
      `select id as "asignacionId", rubro_id as "rubroId", actor_id as "actorId", proveedor_id as "proveedorId",
              concepto, municipio, cantidad, unidad, precio_unitario_cop as "precioUnitarioCop",
              monto_cop as "montoCop", pagado_cop as "pagadoCop", estado, solicitada_por as "solicitadaPor",
              aprobada_por as "aprobadaPor", creado_en as "creadoEn"
         from asignaciones where workspace_id = $1 order by creado_en desc,id`,
      [workspaceId],
    );
    return filas.rows;
  });
}
