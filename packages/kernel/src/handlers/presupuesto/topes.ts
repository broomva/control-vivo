import {
  type RubroCascada,
  repartoValido,
  rubroCrear,
  topeCop,
  topesDefinir,
  topesReasignar,
  usadoCop,
} from "@control-vivo/ontology";
import { type ContextoAccion, registrarHandler } from "../../ejecutor";
import { bloqueo, leerRubros, resultado } from "./comun";

registrarHandler(
  rubroCrear,
  async ({ tx, workspace }, { codigo, nombre, frente, urgencia, pisoBps }) => {
    const rubro = await tx.query<{ id: string }>(
      `insert into rubros (workspace_id, codigo, nombre, frente, urgencia, piso_bps, tope_bps)
     values ($1,$2,$3,$4,$5,$6,0) on conflict (workspace_id,codigo) do nothing returning id`,
      [workspace.id, codigo, nombre, frente, urgencia, pisoBps],
    );
    if (!rubro.rowCount)
      return bloqueo("RUBRO_DUPLICADO", "Ya hay un rubro con ese código.");
    return resultado({ rubroId: rubro.rows[0].id });
  },
);

async function aplicarTopes(
  { tx, workspace, usuario }: ContextoAccion,
  rubros: RubroCascada[],
  reparto: Map<string, number>,
  motivo: string,
  operacion: "definir" | "reasignar",
) {
  const cambios = [];
  for (const rubro of rubros) {
    const { rubroId, topeBps, pisoBps } = rubro;
    const bps = reparto.get(rubroId);
    if (bps === undefined)
      return bloqueo(
        "REPARTO_INVALIDO",
        "Falta un rubro del espacio en el reparto.",
      );
    // El reparto completo debe respetar todos los pisos. Un traslado puede
    // financiar por etapas un rubro nuevo, que comienza con tope cero.
    if (bps < pisoBps && (operacion === "definir" || bps < topeBps))
      return bloqueo(
        "PISO_PROTEGIDO",
        "El nuevo tope está por debajo del piso protegido.",
        { rubroId, pisoBps },
      );
    if (bps === topeBps) continue;
    // El coordinador no puede quitar porcentaje ya usado. Solo una caída del
    // total puede dejar un rubro sobre su tope y congelar nuevas asignaciones.
    const nuevoTope = topeCop(workspace.totalComprometidoCop, bps);
    const usado = usadoCop(rubro);
    // Un rescate puede necesitar varios traslados antes de cubrir el faltante.
    if (bps < topeBps && nuevoTope < usado)
      return bloqueo(
        "TOPE_BAJO_LO_USADO",
        "El nuevo tope no cubre lo ya asignado.",
        { rubroId, topeCop: nuevoTope.toString(), usadoCop: usado.toString() },
      );
    cambios.push({ rubroId, bpsAntes: topeBps, bpsDespues: bps });
  }
  if (cambios.length) {
    await tx.query(
      `with actualizados as (
         update rubros r set tope_bps = c."bpsDespues"
           from jsonb_to_recordset($2::jsonb) as c("rubroId" uuid, "bpsAntes" int, "bpsDespues" int)
          where r.workspace_id = $1 and r.id = c."rubroId"
          returning r.id, c."bpsAntes", r.tope_bps
       )
       insert into cambios_tope (workspace_id, rubro_id, bps_antes, bps_despues, motivo, usuario_id)
       select $1, id, "bpsAntes", tope_bps, $3, $4 from actualizados`,
      [workspace.id, JSON.stringify(cambios), motivo, usuario.id],
    );
  }
  return resultado({ cambios });
}

registrarHandler(topesDefinir, async (ctx, { reparto, motivo }) => {
  const rubros = await leerRubros(ctx, true);
  const porcentajes = new Map(reparto.map((r) => [r.rubroId, r.bps]));
  if (
    porcentajes.size !== reparto.length ||
    reparto.length !== rubros.length ||
    !repartoValido([...porcentajes.values()])
  ) {
    return bloqueo(
      "REPARTO_INVALIDO",
      "Incluya cada rubro una sola vez y distribuya el 100 % del presupuesto.",
    );
  }
  return aplicarTopes(ctx, rubros, porcentajes, motivo, "definir");
});

registrarHandler(
  topesReasignar,
  async (ctx, { desdeRubroId, haciaRubroId, bps, motivo }) => {
    const rubros = await leerRubros(ctx, true);
    const desde = rubros.find((r) => r.rubroId === desdeRubroId);
    const hacia = rubros.find((r) => r.rubroId === haciaRubroId);
    if (!desde || !hacia || desde === hacia) {
      return bloqueo(
        "TRASLADO_INVALIDO",
        "Seleccione dos rubros distintos del mismo espacio.",
      );
    }
    if (bps > desde.topeBps)
      return bloqueo(
        "TRASLADO_INVALIDO",
        "El traslado supera el porcentaje del rubro de origen.",
      );
    if (!repartoValido(rubros.map((r) => r.topeBps)))
      return bloqueo(
        "REPARTO_INVALIDO",
        "Los topes vigentes deben sumar el 100 % antes de trasladar cupo.",
      );
    const porcentajes = new Map([
      [desdeRubroId, desde.topeBps - bps],
      [haciaRubroId, hacia.topeBps + bps],
    ]);
    return aplicarTopes(ctx, [desde, hacia], porcentajes, motivo, "reasignar");
  },
);
