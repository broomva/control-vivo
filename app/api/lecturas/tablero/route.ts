import { leerTablero } from "@control-vivo/kernel";
import {
  exigirSesionLectura,
  respuestaError,
  respuestaJson,
} from "../compartido";

/** Lectura del cuadre por rubro, recalculado desde el total comprometido vigente. */
export async function GET(solicitud: Request) {
  const acceso = await exigirSesionLectura(solicitud);
  if ("respuesta" in acceso) {
    return acceso.respuesta;
  }

  const tablero = await leerTablero(acceso.sesion.workspaceId);
  if (!tablero) {
    return respuestaError(
      "WORKSPACE_DESCONOCIDO",
      "El espacio de trabajo no existe.",
      404,
    );
  }

  return respuestaJson(tablero);
}
