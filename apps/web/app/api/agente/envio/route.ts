import { responderAgente } from "@/lib/agente";
import { prepararEnvioAgente } from "@/lib/agente-envio";
import { respuestaError, respuestaJson } from "../../lecturas/compartido";
import { exigirAgente, sinUrlPublica, urlBaseConfigurada } from "../compartido";

/**
 * Ruta stateful para el canal de WhatsApp: `POST /api/agente/envio` con
 * `{ idProveedor, tokenReclamo, plan, usoModelo? }`.
 *
 * - Solo acepta la credencial por token del agente (`exigirAgente`).
 * - Lee el rol exclusivamente desde la fila admitida en `agente_mensajes`.
 * - Sin URL pública configurada (`urlBaseConfigurada() === null`), cierra la
 *   fila como `fallido` y responde `503 SIN_URL_PUBLICA` sin renderizar ni enviar.
 * - Ejecuta `responderAgente` en proceso y mueve `en_proceso → enviando` por CAS
 *   guardando el cuerpo renderizado, hash y traza completa. Si el CAS pierde
 *   responde `409` y el agente no envía nada.
 */
export async function POST(solicitud: Request) {
  const acceso = await exigirAgente(solicitud);
  if ("respuesta" in acceso) return acceso.respuesta;

  let cuerpo: unknown;
  try {
    cuerpo = await solicitud.json();
  } catch {
    cuerpo = null;
  }

  const urlBase = urlBaseConfigurada();
  const resultado = await prepararEnvioAgente(
    { responderAgente },
    {
      workspaceId: acceso.workspaceId,
      urlBase,
      solicitud: cuerpo,
    },
  );

  if (!resultado.ok) {
    if (resultado.status === 503) {
      return sinUrlPublica();
    }
    return respuestaError(
      resultado.codigo,
      resultado.mensaje,
      resultado.status,
    );
  }

  return respuestaJson(resultado.datos, 200);
}
