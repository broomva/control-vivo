import {
  conLectura,
  ejecutar,
  leerVerificacionesAgente,
} from "@control-vivo/kernel";
import { agenteVerificar, solicitudAccion } from "@control-vivo/ontology";
import { exigirAgente } from "../../agente/compartido";
import { respuestaError, respuestaJson } from "../../lecturas/compartido";

export const maxDuration = 30;

export async function GET(request: Request) {
  const acceso = await exigirAgente(request);
  if ("respuesta" in acceso) return acceso.respuesta;
  const id = agenteVerificar.entrada.shape.proveedorId.safeParse(
    new URL(request.url).searchParams.get("proveedorId"),
  );
  if (!id.success)
    return respuestaError(
      "ID_INVALIDO",
      "Indique el identificador del proveedor.",
      400,
    );
  const datos = await conLectura((tx) =>
    leerVerificacionesAgente(tx, acceso.workspaceId, id.data),
  );
  return datos
    ? respuestaJson(datos)
    : respuestaError(
        "PROVEEDOR_NO_HABILITADO",
        "Se requiere una persona jurídica inscrita en el espacio.",
        404,
      );
}

export async function POST(request: Request) {
  const acceso = await exigirAgente(request);
  if ("respuesta" in acceso) return acceso.respuesta;
  const solicitud = solicitudAccion.safeParse(
    await request.json().catch(() => null),
  );
  if (
    !solicitud.success ||
    !agenteVerificar.entrada.safeParse(solicitud.data.payload).success
  )
    return respuestaError(
      "ENTRADA_INVALIDA",
      "Indique el identificador del proveedor y una fuente admitida.",
      400,
    );
  const resultado = await ejecutar({
    ...solicitud.data,
    workspaceId: acceso.workspaceId,
    usuario: { id: "agente", rol: "service_agent" },
    actionId: agenteVerificar.id,
  });
  return respuestaJson(
    resultado,
    resultado.ok ? 200 : resultado.error ? 400 : 409,
  );
}
