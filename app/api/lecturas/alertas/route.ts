import { conLectura } from "@control-vivo/kernel";
import type { NivelAlerta } from "@control-vivo/ontology";
import {
  exigirSesionLectura,
  fechaIso,
  respuestaError,
  respuestaJson,
} from "../compartido";

const ESTADOS_VALIDOS = new Set(["abierta", "resuelta", "todas"]);

/**
 * Alertas del espacio de trabajo. Por defecto devuelve las alertas abiertas;
 * acepta `?desde=<iso>` para consultar solo las creadas después de una marca
 * temporal (por ejemplo, desde la última ronda del agente).
 */
export async function GET(solicitud: Request) {
  const acceso = await exigirSesionLectura(solicitud);
  if ("respuesta" in acceso) {
    return acceso.respuesta;
  }

  const url = new URL(solicitud.url);
  const desdeTexto = url.searchParams.get("desde");
  const estadoParam = url.searchParams.get("estado") ?? "abierta";
  const limiteParam = url.searchParams.get("limite");

  if (!ESTADOS_VALIDOS.has(estadoParam)) {
    return respuestaError(
      "PARAMETRO_INVALIDO",
      "El parámetro 'estado' debe ser 'abierta', 'resuelta' o 'todas'.",
      400,
    );
  }

  let desdeIso: string | null = null;
  if (desdeTexto !== null && desdeTexto.trim() !== "") {
    const ms = Date.parse(desdeTexto);
    if (Number.isNaN(ms)) {
      return respuestaError(
        "PARAMETRO_INVALIDO",
        "El parámetro 'desde' debe ser una fecha ISO-8601 válida.",
        400,
      );
    }
    desdeIso = new Date(ms).toISOString();
  }

  let limite = 100;
  if (limiteParam !== null && limiteParam.trim() !== "") {
    const numero = Number(limiteParam);
    if (!Number.isInteger(numero) || numero < 1 || numero > 200) {
      return respuestaError(
        "PARAMETRO_INVALIDO",
        "El parámetro 'limite' debe ser un entero entre 1 y 200.",
        400,
      );
    }
    limite = numero;
  }

  const { workspaceId } = acceso.sesion;

  const resultado = await conLectura(async (tx) => {
    const condiciones: string[] = ["a.workspace_id = $1"];
    const parametros: unknown[] = [workspaceId];

    if (estadoParam !== "todas") {
      parametros.push(estadoParam);
      condiciones.push(`a.estado = $${parametros.length}`);
    }

    if (desdeIso !== null) {
      parametros.push(desdeIso);
      condiciones.push(`a.creado_en > $${parametros.length}::timestamptz`);
    }

    parametros.push(limite);
    const filas = await tx.query<{
      id: string;
      evento_id: string | null;
      action_id: string | null;
      usuario_id: string | null;
      rol: string | null;
      nivel: NivelAlerta;
      codigo: string;
      mensaje: string;
      datos: Record<string, unknown>;
      estado: "abierta" | "resuelta";
      creado_en: Date | string;
    }>(
      `select a.id, a.evento_id, e.action_id, e.usuario_id, e.rol,
              a.nivel, a.codigo, a.mensaje, a.datos, a.estado, a.creado_en
         from alertas a
         left join spine_events e on e.id = a.evento_id
        where ${condiciones.join(" and ")}
        order by a.creado_en desc, a.id desc
        limit $${parametros.length}`,
      parametros,
    );

    return filas.rows.map((fila) => ({
      id: fila.id,
      eventoId: fila.evento_id,
      actionId: fila.action_id,
      usuarioId: fila.usuario_id,
      rol: fila.rol,
      nivel: fila.nivel,
      codigo: fila.codigo,
      mensaje: fila.mensaje,
      datos: fila.datos ?? {},
      estado: fila.estado,
      creadoEn: fechaIso(fila.creado_en),
    }));
  });

  return respuestaJson({
    workspaceId,
    estado: estadoParam,
    desde: desdeIso,
    total: resultado.length,
    alertas: resultado,
    consultadoEn: new Date().toISOString(),
  });
}
