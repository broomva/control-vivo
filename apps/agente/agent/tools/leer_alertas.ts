import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura, type OpcionesHttp } from "../lib/cliente";
import { enlaceMesa } from "../lib/enlaces";
import { estadoAgente } from "../lib/estado";
import {
  esAlertaValida,
  LIMITE_LECTURA_ALERTAS,
  limpiarAlertasParaConversacion,
  type NivelFiltroAlertas,
} from "../lib/etiquetas-alertas";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";
import {
  CODIGOS_EXCLUIDOS_RONDA,
  type EstadoSesionAgente,
  type SnapshotAlertas,
} from "../lib/simulacion";

export async function consultarAlertasOperativas(
  input: { nivel?: NivelFiltroAlertas },
  http: OpcionesHttp = {},
) {
  const respuesta = await leerLectura<SnapshotAlertas>(
    "/api/lecturas/alertas",
    {
      nivel: input.nivel,
      excluirCodigo: CODIGOS_EXCLUIDOS_RONDA.join(","),
      limite: LIMITE_LECTURA_ALERTAS,
    },
    http,
  );
  const enlace = enlaceMesa("alertas");
  if (
    respuesta.ok &&
    typeof respuesta.datos === "object" &&
    respuesta.datos !== null &&
    Array.isArray(respuesta.datos.alertas) &&
    (respuesta.datos.alertas.length === 0 ||
      respuesta.datos.alertas.some(esAlertaValida))
  ) {
    return {
      ok: true as const,
      status: respuesta.status,
      snapshot: respuesta.datos,
      datos: limpiarAlertasParaConversacion(respuesta.datos, {
        nivel: input.nivel,
      }),
      enlaceMesa: enlace,
    };
  }
  if (respuesta.ok) {
    return {
      ok: false as const,
      status: respuesta.status,
      error: {
        codigo: "RESPUESTA_VACIA",
        mensaje:
          "La lectura de alertas devolvió una respuesta vacía o inválida.",
      },
      enlaceMesa: enlace,
    };
  }
  return {
    ...respuesta,
    ok: false as const,
    enlaceMesa: enlace,
  };
}

export async function ejecutarLecturaAlertas(
  input: { nivel?: NivelFiltroAlertas },
  deps: {
    actualizarEstado?: (
      fn: (actual: EstadoSesionAgente) => EstadoSesionAgente,
    ) => void;
    http?: OpcionesHttp;
  } = {},
) {
  const resultado = await consultarAlertasOperativas(input, deps.http);
  if (resultado.ok) {
    const { snapshot, ...salida } = resultado;
    if (!input.nivel && snapshot.alertas.every(esAlertaValida)) {
      deps.actualizarEstado?.((actual) => ({
        ...actual,
        ultimasAlertas: snapshot,
      }));
    }
    return salida;
  }
  return resultado;
}

const herramienta = defineTool({
  description:
    "Consulta las alertas operativas abiertas del espacio de trabajo (GET /api/lecturas/alertas), filtrables opcionalmente por nivel (`aviso`, `revision`, `bloqueo`). Excluye en el servidor las trazas internas del agente (`AGENTE_NOTA` y `AGENTE_MENSAJE`) y pide hasta 200 filas. Sin filtro de nivel, `totalAlertasOperativas` es el total real de alertas operativas abiertas y `alertasAbiertas` en `leer_tablero` puede ser mayor porque incluye además las trazas internas del agente. Con filtro `nivel`, el conteo corresponde solo a ese nivel y no es comparable con el total general de `leer_tablero` (no atribuya esa diferencia a trazas internas; indique que el listado está filtrado por nivel). Si `nivelConfirmadoPorServidor` es `false`, no hay conteo ni cota superior (`totalAlertasOperativas` y `cotaSuperiorAlertasOperativas` son `null`): indique explícitamente que no se pudo confirmar el conteo para ese nivel. Si `totalConfiable` es `false` con `cotaSuperiorAlertasOperativas` distinto de `null`, no afirme un total exacto y cite la cota siempre precedida de un calificador («hasta N», «como máximo N», «a lo sumo N» o «no más de N»). Si `truncado` es `true`, `resumenPorReglaDeLasDevueltas` y `alertas` cubren solo las primeras `devueltas` alertas más recientes y el desglose es parcial: aclárelo siempre al responder.",
  inputSchema: z.object({
    nivel: z
      .enum(["aviso", "revision", "bloqueo"])
      .optional()
      .describe("Filtro opcional por nivel de alerta."),
  }),
  async execute(input) {
    return ejecutarLecturaAlertas(input, {
      actualizarEstado: (fn) => estadoAgente.update(fn),
    });
  },
});

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "leer_alertas",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? herramienta
    : null,
);
