import { leerVentanasWhatsApp } from "@control-vivo/kernel";
import { respuestaJson } from "../../lecturas/compartido";
import { exigirAgente } from "../compartido";

export async function GET(solicitud: Request) {
  const acceso = await exigirAgente(solicitud);
  if ("respuesta" in acceso) return acceso.respuesta;
  const { workspaceId } = acceso;
  return respuestaJson({
    workspaceId,
    ventanas: await leerVentanasWhatsApp(workspaceId),
  });
}
