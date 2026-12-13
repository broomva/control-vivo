import { flujoDelFondo } from "@control-vivo/kernel";
import {
  exigirSesionLectura,
  respuestaError,
  respuestaJson,
} from "../compartido";

/**
 * Flujo de los fondos del espacio en vivo: aportantes, fondo, rubros,
 * proveedores y la etapa más avanzada de cada peso. Las personas naturales
 * van agrupadas, sin nombre ni documento.
 */
export async function GET(solicitud: Request) {
  const acceso = await exigirSesionLectura(solicitud);
  if ("respuesta" in acceso) {
    return acceso.respuesta;
  }

  const flujo = await flujoDelFondo(acceso.sesion.workspaceId);
  if (!flujo) {
    return respuestaError(
      "WORKSPACE_DESCONOCIDO",
      "El espacio de trabajo no existe.",
      404,
    );
  }

  return respuestaJson(flujo);
}
