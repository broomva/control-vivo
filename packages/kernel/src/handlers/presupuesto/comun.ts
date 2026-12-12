import type { Alerta, RubroCascada } from "@control-vivo/ontology";
import type { ContextoAccion, SalidaHandler } from "../../ejecutor";

export function bloqueo(
  codigo: string,
  mensaje: string,
  datos: Record<string, unknown> = {},
): SalidaHandler {
  return {
    decision: "bloqueado",
    alertas: [{ nivel: "bloqueo", codigo, mensaje, datos }],
    datos,
  };
}

export function resultado(
  datos: Record<string, unknown>,
  alertas: Alerta[] = [],
): SalidaHandler {
  return {
    decision: alertas.some((a) => a.nivel === "revision")
      ? "revision"
      : "permitido",
    alertas,
    datos,
  };
}

export async function existeActor(
  { tx, workspace }: ContextoAccion,
  actorId: string,
) {
  const actor = await tx.query(
    "select id from actores where workspace_id = $1 and id = $2",
    [workspace.id, actorId],
  );
  return actor.rowCount === 1;
}

export async function leerRubros(
  { tx, workspace }: ContextoAccion,
  bloquear = false,
): Promise<(RubroCascada & { codigo: string })[]> {
  const filas = await tx.query<{
    id: string;
    codigo: string;
    es_reserva: boolean;
    urgencia: number;
    piso_bps: number;
    tope_bps: number;
    apartada_cop: string;
    contratada_cop: string;
    pagada_cop: string;
  }>(
    `select id, codigo, es_reserva, urgencia, piso_bps, tope_bps, apartada_cop, contratada_cop, pagada_cop
       from rubros where workspace_id = $1 order by codigo ${bloquear ? "for update" : ""}`,
    [workspace.id],
  );
  return filas.rows.map((r) => ({
    rubroId: r.id,
    codigo: r.codigo,
    esReserva: r.es_reserva,
    urgencia: r.urgencia,
    pisoBps: r.piso_bps,
    topeBps: r.tope_bps,
    apartadaCop: BigInt(r.apartada_cop),
    contratadaCop: BigInt(r.contratada_cop),
    pagadaCop: BigInt(r.pagada_cop),
  }));
}
