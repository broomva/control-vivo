import { prepararEnvioConversacionalAgente } from "@/lib/agente-envio";
import { respuestaError, respuestaJson } from "../../lecturas/compartido";
import { exigirAgente, sinUrlPublica, urlBaseConfigurada } from "../compartido";

/**
 * `POST /api/agente/envio-conversacional`
 *
 * Aplica la guarda de salida de 5 reglas en el servidor antes de Kapso y, si
 * aprueba, mueve `en_proceso → enviando` por CAS devolviendo las partes listas
 * para WhatsApp. Si la guarda rechaza devuelve `422 GUARDA_RECHAZADA` con
 * `notaCorreccion` para que el agente regenere una vez o caiga al respaldo.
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
  const resultado = await prepararEnvioConversacionalAgente(
    {},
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
    if (resultado.status === 422) {
      return respuestaJson(
        {
          ok: false,
          error: {
            codigo: resultado.codigo,
            mensaje: resultado.mensaje,
          },
          violaciones: resultado.violaciones,
          notaCorreccion: resultado.notaCorreccion,
          reintentoHasta: resultado.reintentoHasta,
        },
        422,
      );
    }
    return respuestaError(
      resultado.codigo,
      resultado.mensaje,
      resultado.status,
    );
  }

  return respuestaJson(resultado.datos, 200);
}
