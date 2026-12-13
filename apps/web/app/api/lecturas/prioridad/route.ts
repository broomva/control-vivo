import { conInstantanea, leerAlertasPriorizadasEn } from "@control-vivo/kernel";
import type { NivelAlerta } from "@control-vivo/ontology";
import {
  exigirSesionLectura,
  respuestaError,
  respuestaJson,
} from "../compartido";

const NIVELES_VALIDOS = new Set<NivelAlerta>(["aviso", "revision", "bloqueo"]);
const LIMITE_DEFECTO = 50;
const LIMITE_MAXIMO = 200;

/**
 * Alertas abiertas del espacio de trabajo ordenadas por prioridad aprendida
 * a partir de los desenlaces reales de la Mesa (confirmadas vs descartadas),
 * la severidad base de la regla y el monto en juego.
 */
export async function GET(solicitud: Request) {
  const acceso = await exigirSesionLectura(solicitud);
  if ("respuesta" in acceso) {
    return acceso.respuesta;
  }

  const url = new URL(solicitud.url);
  const nivelParam = url.searchParams.get("nivel");
  const limiteParam = url.searchParams.get("limite");

  let nivel: NivelAlerta | undefined;
  if (nivelParam !== null && nivelParam.trim() !== "") {
    if (!NIVELES_VALIDOS.has(nivelParam as NivelAlerta)) {
      return respuestaError(
        "PARAMETRO_INVALIDO",
        "El parámetro 'nivel' debe ser 'aviso', 'revision' o 'bloqueo'.",
        400,
      );
    }
    nivel = nivelParam as NivelAlerta;
  }

  let limite = LIMITE_DEFECTO;
  if (limiteParam !== null && limiteParam.trim() !== "") {
    if (!/^\d+$/.test(limiteParam.trim())) {
      return respuestaError(
        "PARAMETRO_INVALIDO",
        `El parámetro 'limite' debe ser un entero entre 1 y ${LIMITE_MAXIMO}.`,
        400,
      );
    }
    const parsed = Number.parseInt(limiteParam.trim(), 10);
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > LIMITE_MAXIMO) {
      return respuestaError(
        "PARAMETRO_INVALIDO",
        `El parámetro 'limite' debe ser un entero entre 1 y ${LIMITE_MAXIMO}.`,
        400,
      );
    }
    limite = parsed;
  }

  const resultado = await conInstantanea((tx) =>
    leerAlertasPriorizadasEn(tx, acceso.sesion.workspaceId, {
      nivel,
      limite,
    }),
  );

  return respuestaJson({
    alertas: resultado.alertas.map((a) => ({
      id: a.id,
      eventoId: a.eventoId,
      actionId: a.actionId,
      nivel: a.nivel,
      codigo: a.codigo,
      mensaje: a.mensaje,
      creadoEn: a.creadoEn,
      proveedorId: a.proveedorId,
      proveedorNombre: a.proveedorNombre,
      montoCop: a.montoCop,
      puntaje: a.puntaje,
      partes: a.partes,
      explicacion: a.explicacion,
    })),
    total: resultado.total,
    devueltas: resultado.devueltas,
    limite: resultado.limite,
    truncado: resultado.truncado,
    totalDesenlaces: resultado.totalDesenlaces,
    prior: resultado.prior,
    consultadoEn: new Date().toISOString(),
  });
}
