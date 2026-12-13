import { responderAgente } from "@/lib/agente";
import { respuestaError, respuestaJson } from "../../lecturas/compartido";
import {
  esRolAgente,
  exigirAgente,
  sinUrlPublica,
  urlBaseConfigurada,
} from "../compartido";

/**
 * Superficie sin estado: `POST /api/agente/responder` con `{ rol, plan }`.
 * Un plan inválido no es un error: la respuesta es la ayuda.
 */
export async function POST(solicitud: Request) {
  const acceso = await exigirAgente(solicitud);
  if ("respuesta" in acceso) return acceso.respuesta;
  const urlBase = urlBaseConfigurada();
  if (!urlBase) return sinUrlPublica();
  let cuerpo: unknown;
  try {
    cuerpo = await solicitud.json();
  } catch {
    cuerpo = null;
  }
  const { rol, plan } = (cuerpo ?? {}) as { rol?: unknown; plan?: unknown };
  if (!esRolAgente(rol)) {
    return respuestaError("ROL_INVALIDO", "Rol desconocido.", 400);
  }
  return respuestaJson(
    await responderAgente(
      { urlBase },
      { workspaceId: acceso.workspaceId, rol, plan },
    ),
  );
}
