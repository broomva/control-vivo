import { conLectura } from "@control-vivo/kernel";
import type { NivelAlerta } from "@control-vivo/ontology";
import {
  exigirSesionLectura,
  fechaIso,
  respuestaError,
  respuestaJson,
} from "../compartido";

const ESTADOS_VALIDOS = new Set(["abierta", "resuelta", "todas"]);
const CODIGO_RE = /^[A-Z0-9_]{1,64}$/;

/**
 * Alertas del espacio de trabajo. Por defecto devuelve las alertas abiertas;
 * acepta `?desde=<iso>`, `?excluirCodigo=<CODIGO>` (por ejemplo `AGENTE_NOTA`)
 * y devuelve además `ultimaNotaAgente` (cursor de la última ronda registrada).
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
  const excluirCodigoRaw = url.searchParams.get("excluirCodigo");
  const excluirCodigos =
    excluirCodigoRaw !== null && excluirCodigoRaw.trim() !== ""
      ? excluirCodigoRaw
          .split(",")
          .map((c) => c.trim())
          .filter((c) => c.length > 0)
      : [];

  if (!ESTADOS_VALIDOS.has(estadoParam)) {
    return respuestaError(
      "PARAMETRO_INVALIDO",
      "El parámetro 'estado' debe ser 'abierta', 'resuelta' o 'todas'.",
      400,
    );
  }

  for (const codigo of excluirCodigos) {
    if (!CODIGO_RE.test(codigo)) {
      return respuestaError(
        "PARAMETRO_INVALIDO",
        "El parámetro 'excluirCodigo' debe ser uno o más códigos en mayúsculas separados por coma.",
        400,
      );
    }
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

  const { alertas, ultimaNotaAgente } = await conLectura(async (tx) => {
    const condiciones: string[] = ["a.workspace_id = $1"];
    const parametros: unknown[] = [workspaceId];

    if (estadoParam !== "todas") {
      parametros.push(estadoParam);
      condiciones.push(`a.estado = $${parametros.length}`);
    }

    if (excluirCodigos.length > 0) {
      parametros.push(excluirCodigos);
      condiciones.push(`not (a.codigo = any($${parametros.length}::text[]))`);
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
         left join spine_events e
           on e.id = a.evento_id and e.workspace_id = a.workspace_id
        where ${condiciones.join(" and ")}
        order by a.creado_en desc, a.id desc
        limit $${parametros.length}`,
      parametros,
    );

    const notaFila = await tx.query<{
      id: string;
      payload: Record<string, unknown>;
      creado_en: Date | string;
    }>(
      `select id, payload, creado_en
         from spine_events
        where workspace_id = $1
          and action_id = 'agente.nota'
          and decision <> 'bloqueado'
        order by seq desc
        limit 1`,
      [workspaceId],
    );

    const ultima = notaFila.rows[0];
    const ultimaNota = ultima
      ? {
          eventoId: ultima.id,
          resumen:
            typeof ultima.payload?.resumen === "string"
              ? ultima.payload.resumen
              : "",
          referencias: Array.isArray(ultima.payload?.referencias)
            ? ultima.payload.referencias.filter(
                (item): item is string => typeof item === "string",
              )
            : [],
          creadoEn: fechaIso(ultima.creado_en),
        }
      : null;

    return {
      alertas: filas.rows.map((fila) => ({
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
      })),
      ultimaNotaAgente: ultimaNota,
    };
  });

  return respuestaJson({
    workspaceId,
    estado: estadoParam,
    desde: desdeIso,
    excluirCodigo: excluirCodigos.length > 0 ? excluirCodigos.join(",") : null,
    total: alertas.length,
    alertas,
    ultimaNotaAgente,
    consultadoEn: new Date().toISOString(),
  });
}
