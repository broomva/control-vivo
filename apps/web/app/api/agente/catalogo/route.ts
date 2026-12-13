import { catalogoAgente } from "@/lib/agente";
import { respuestaError, respuestaJson } from "../../lecturas/compartido";
import { esRolAgente, exigirAgente, urlBaseDelServidor } from "../compartido";

/** El catálogo cerrado del agente para un rol: `GET /api/agente/catalogo?rol=`. */
export async function GET(solicitud: Request) {
  const acceso = await exigirAgente(solicitud);
  if ("respuesta" in acceso) return acceso.respuesta;
  const rol = new URL(solicitud.url).searchParams.get("rol");
  if (!esRolAgente(rol)) {
    return respuestaError("ROL_INVALIDO", "Rol desconocido.", 400);
  }
  return respuestaJson(
    await catalogoAgente(
      { urlBase: urlBaseDelServidor(solicitud) },
      { workspaceId: acceso.workspaceId, rol },
    ),
  );
}
