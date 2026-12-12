import {
  type Alerta,
  actorRegistrar,
  type EstadoCupo,
  estadoCupo,
  presupuestoComprometer,
  presupuestoRetirar,
  proponerRescate,
} from "@control-vivo/ontology";
import { type ContextoAccion, registrarHandler } from "../../ejecutor";
import { bloqueo, existeActor, leerRubros, resultado } from "./comun";

registrarHandler(
  actorRegistrar,
  async ({ tx, workspace }, { nombre, tipo, nit }) => {
    const actor = await tx.query<{ id: string }>(
      `insert into actores (workspace_id, nombre, tipo, nit) values ($1,$2,$3,$4)
     on conflict (workspace_id, nit) do nothing returning id`,
      [workspace.id, nombre, tipo, nit],
    );
    if (!actor.rowCount)
      return bloqueo(
        "ACTOR_DUPLICADO",
        "Ya hay un actor registrado con ese NIT.",
      );
    return resultado({ actorId: actor.rows[0].id });
  },
);

function saldos(estado: EstadoCupo) {
  return {
    topeCop: estado.topeCop.toString(),
    disponibleCop: estado.disponibleCop.toString(),
    sinRespaldoCop: estado.sinRespaldoCop.toString(),
  };
}

async function cambiarTotal(
  ctx: ContextoAccion,
  compromisoId: string,
  variacion: bigint,
) {
  const { tx, workspace } = ctx;
  const totalAntes = workspace.totalComprometidoCop;
  const totalDespues = totalAntes + variacion;
  await tx.query(
    "update workspaces set total_comprometido_cop = $2 where id = $1",
    [workspace.id, totalDespues],
  );
  const rubros = await leerRubros(ctx);
  const alertas: Alerta[] = [];
  const cambios = rubros.map((rubro) => {
    const { rubroId } = rubro;
    const antes = estadoCupo(totalAntes, rubro);
    const despues = estadoCupo(totalDespues, rubro);
    if (antes.congelado && !despues.congelado) {
      alertas.push({
        nivel: "aviso",
        codigo: "RUBRO_DESCONGELADO",
        mensaje: "El rubro recuperó el respaldo de sus asignaciones.",
        datos: { rubroId },
      });
    }
    if (variacion < 0n && despues.congelado) {
      alertas.push({
        nivel: "revision",
        codigo: "RUBRO_SOBRE_TOPE",
        mensaje:
          "El retiro dejó el rubro sin respaldo suficiente. Se congelan las nuevas asignaciones.",
        datos: {
          rubroId,
          sinRespaldoCop: despues.sinRespaldoCop.toString(),
          rescate: proponerRescate(
            totalDespues,
            rubros,
            rubroId,
            despues.sinRespaldoCop,
          ),
        },
      });
    }
    return { rubroId, antes: saldos(antes), despues: saldos(despues) };
  });
  return resultado(
    {
      compromisoId,
      totalAntesCop: totalAntes.toString(),
      totalDespuesCop: totalDespues.toString(),
      rubros: cambios,
    },
    alertas,
  );
}

registrarHandler(
  presupuestoComprometer,
  async (ctx, { actorId, montoCop, soporte }) => {
    if (!(await existeActor(ctx, actorId)))
      return bloqueo(
        "ACTOR_NO_ENCONTRADO",
        "El actor no está registrado en este espacio.",
      );
    if (
      ctx.workspace.totalComprometidoCop + BigInt(montoCop) >
      9_223_372_036_854_775_807n
    ) {
      return bloqueo(
        "TOTAL_FUERA_DE_RANGO",
        "El total comprometido supera el máximo admitido.",
      );
    }
    const compromiso = await ctx.tx.query<{ id: string }>(
      `insert into compromisos_presupuesto (workspace_id, actor_id, monto_cop, soporte)
     values ($1,$2,$3,$4) returning id`,
      [ctx.workspace.id, actorId, montoCop, soporte],
    );
    return cambiarTotal(ctx, compromiso.rows[0].id, BigInt(montoCop));
  },
);

registrarHandler(presupuestoRetirar, async (ctx, { compromisoId }) => {
  const retiro = await ctx.tx.query<{ monto_cop: string }>(
    `update compromisos_presupuesto set estado = 'retirado', retirado_en = now()
      where workspace_id = $1 and id = $2 and estado = 'vigente' returning monto_cop`,
    [ctx.workspace.id, compromisoId],
  );
  if (!retiro.rowCount)
    return bloqueo(
      "COMPROMISO_NO_VIGENTE",
      "No hay un compromiso vigente con ese identificador.",
    );
  return cambiarTotal(ctx, compromisoId, -BigInt(retiro.rows[0].monto_cop));
});
