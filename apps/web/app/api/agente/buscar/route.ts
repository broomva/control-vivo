import {
  buscarEnWeb,
  ErrorBusqueda,
  solicitudBusqueda,
} from "@/lib/agente/busqueda";
import { contieneDatoPrivado } from "@/lib/agente/guarda-salida";
import { respuestaError, respuestaJson } from "../../lecturas/compartido";
import { exigirAgente } from "../compartido";

export async function POST(solicitud: Request) {
  const acceso = await exigirAgente(solicitud);
  if ("respuesta" in acceso) return acceso.respuesta;
  const entrada = solicitudBusqueda.safeParse(
    await solicitud.json().catch(() => null),
  );
  if (!entrada.success || contieneDatoPrivado(entrada.data.consulta))
    return respuestaError(
      "CONSULTA_INVALIDA",
      "Revise la consulta y la URL HTTPS.",
      400,
    );
  try {
    return respuestaJson(await buscarEnWeb(entrada.data));
  } catch (error) {
    if (error instanceof ErrorBusqueda)
      return respuestaError(
        error.codigo,
        "Búsqueda no disponible.",
        error.status,
      );
    throw error;
  }
}
