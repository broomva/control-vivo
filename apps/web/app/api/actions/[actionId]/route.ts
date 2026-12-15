import { ejecutar } from "@control-vivo/kernel";
import { solicitudAccion } from "@control-vivo/ontology";
import { after } from "next/server";
import { senalDeMesa } from "@/lib/despertar-mesa";
import { errorConfiguracionAgente, resolverSesion } from "@/lib/sesion";

export const maxDuration = 30;

/** El único punto de escritura de la plataforma. */
export async function POST(
  solicitud: Request,
  contexto: RouteContext<"/api/actions/[actionId]">,
) {
  const { actionId } = await contexto.params;
  const sesion = await resolverSesion(solicitud);
  if (!sesion) {
    return (
      errorConfiguracionAgente(solicitud.headers) ??
      Response.json(
        {
          error: {
            codigo: "SIN_SESION",
            mensaje: "Inicia sesión para ejecutar acciones.",
          },
        },
        { status: 401 },
      )
    );
  }
  const cuerpo = solicitudAccion.safeParse(
    await solicitud.json().catch(() => null),
  );
  if (!cuerpo.success) {
    return Response.json(
      {
        error: {
          codigo: "SOLICITUD_INVALIDA",
          mensaje: "Se espera { payload, mode, idempotencyKey }.",
        },
      },
      { status: 400 },
    );
  }
  const resultado = await ejecutar({
    workspaceId: sesion.workspaceId,
    actionId,
    payload: cuerpo.data.payload,
    mode: cuerpo.data.mode,
    idempotencyKey: cuerpo.data.idempotencyKey,
    usuario: sesion.usuario,
  });
  if (
    cuerpo.data.mode === "commit" &&
    !resultado.error &&
    !resultado.repetido &&
    resultado.alertas.length &&
    !actionId.startsWith("agente.")
  ) {
    const aviso = senalDeMesa(sesion.workspaceId);
    if (aviso)
      after(async () => {
        try {
          if ((await fetch(aviso)).ok) return;
        } catch {}
        console.warn("mesa.evento.no_entregado");
      });
  }
  const estado = resultado.error
    ? resultado.error.codigo === "ROL_NO_AUTORIZADO"
      ? 403
      : 400
    : resultado.decision === "bloqueado"
      ? 409
      : 200;
  return Response.json(resultado, { status: estado });
}
