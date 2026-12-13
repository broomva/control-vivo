import { createHash } from "node:crypto";
import {
  ejecutar,
  leerMensajeAgenteParaEnvio,
  type MensajeAgenteAdmitido,
  type RolMensajeAgente,
} from "@control-vivo/kernel";
import type {
  IntencionMensajeAgente,
  TipoEnlaceAgente,
} from "@control-vivo/ontology";
import { z } from "zod";

/**
 * Contrato exacto de `responderAgente` exportado desde `apps/web/lib/agente`
 * (PR #54, head `f65ecda`). Se declara aquí como interfaz estructural para
 * probar `prepararEnvioAgente` antes de que #54 aterrice en `main`; en cuanto
 * #54 entre a `main`, `apps/web/app/api/agente/envio/route.ts` pasará
 * directamente `responderAgente` desde `@/lib/agente`.
 */
export interface RespuestaRenderizadaAgente {
  cuerpo: string;
  intencionEfectiva: IntencionMensajeAgente;
  plantilla: string;
  version: string;
  hechos: Record<string, unknown>;
  enlaces: Array<{ kind: TipoEnlaceAgente; key: string | null }>;
}

export type FuncionResponderAgente = (
  ctx: { urlBase: string },
  params: {
    workspaceId: string;
    rol: RolMensajeAgente;
    plan: unknown;
  },
) => Promise<RespuestaRenderizadaAgente>;

export const esquemaSolicitudEnvioAgente = z
  .object({
    idProveedor: z.string().trim().min(1).max(160),
    tokenReclamo: z.string().trim().min(8).max(120),
    plan: z.unknown(),
    usoModelo: z.boolean().optional().default(false),
  })
  .strict();

export type SolicitudEnvioAgente = z.infer<typeof esquemaSolicitudEnvioAgente>;

export type ResultadoPreparacionEnvio =
  | {
      ok: true;
      status: 200;
      datos: {
        cuerpo: string;
        intencionEfectiva: IntencionMensajeAgente;
        plantilla: string;
        version: string;
        hechos: Record<string, unknown>;
        enlaces: Array<{ kind: TipoEnlaceAgente; key: string | null }>;
        hashRespuesta: string;
        longitudTexto: number;
      };
    }
  | {
      ok: false;
      status: 400 | 409 | 500;
      codigo: string;
      mensaje: string;
    };

export interface DependenciasPrepararEnvio {
  responderAgente: FuncionResponderAgente;
  leerMensaje?: (
    workspaceId: string,
    canal: "whatsapp",
    idProveedor: string,
  ) => Promise<MensajeAgenteAdmitido | null>;
  ejecutarAccion?: typeof ejecutar;
}

function extraerParametrosPlan(plan: unknown): Record<string, string> {
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
    return {};
  }
  const crudo = (plan as Record<string, unknown>).parametros;
  if (!crudo || typeof crudo !== "object" || Array.isArray(crudo)) {
    return {};
  }
  const salida: Record<string, string> = {};
  for (const [k, v] of Object.entries(crudo as Record<string, unknown>)) {
    if (typeof v === "string" && k.length <= 40 && v.length <= 120) {
      salida[k] = v;
    }
  }
  return salida;
}

/**
 * Núcleo de `POST /api/agente/envio`:
 * 1. Lee la fila admitida en PostgreSQL (`rol` y `destinatarioHash` salen
 *    exclusivamente de la fila persistida, jamás de la solicitud HTTP).
 * 2. Verifica estado `en_proceso` y coincidencia exacta de `tokenReclamo`; si
 *    no coincide devuelve `409` sin invocar render ni envío.
 * 3. Llama en proceso a `responderAgente({ urlBase }, { workspaceId, rol, plan })`.
 * 4. Mueve `en_proceso → enviando` por CAS en el kernel sobre `tokenReclamo`,
 *    almacenando `intencionEfectiva`, `parametros`, `plantilla`, `version`,
 *    `hechos`, `enlaces`, `hashRespuesta`, `longitudTexto`, `cuerpoRenderizado`
 *    y `usoModelo`. Si el CAS pierde, devuelve `409` y el agente no envía nada.
 */
export async function prepararEnvioAgente(
  deps: DependenciasPrepararEnvio,
  params: {
    workspaceId: string;
    urlBase: string;
    solicitud: unknown;
  },
): Promise<ResultadoPreparacionEnvio> {
  const leido = esquemaSolicitudEnvioAgente.safeParse(params.solicitud);
  if (!leido.success) {
    return {
      ok: false,
      status: 400,
      codigo: "SOLICITUD_INVALIDA",
      mensaje: "Faltan idProveedor, tokenReclamo o plan válidos.",
    };
  }

  const { idProveedor, tokenReclamo, plan, usoModelo } = leido.data;
  const leerMensaje = deps.leerMensaje ?? leerMensajeAgenteParaEnvio;
  const ejecutarAccion = deps.ejecutarAccion ?? ejecutar;

  const fila = await leerMensaje(params.workspaceId, "whatsapp", idProveedor);
  if (!fila) {
    return {
      ok: false,
      status: 409,
      codigo: "MENSAJE_NO_ADMITIDO",
      mensaje: "No existe un mensaje admitido en proceso para ese idProveedor.",
    };
  }
  if (fila.estado !== "en_proceso" || fila.reclamadoPor !== tokenReclamo) {
    return {
      ok: false,
      status: 409,
      codigo: "CAS_PERDIDO",
      mensaje:
        "El arrendamiento del mensaje cambió o ya no está en_proceso para este tokenReclamo.",
    };
  }

  // El rol viene exclusivamente de la fila admitida, nunca del cuerpo de la solicitud.
  const respuesta = await deps.responderAgente(
    { urlBase: params.urlBase },
    {
      workspaceId: params.workspaceId,
      rol: fila.rol,
      plan,
    },
  );

  const hashRespuesta = createHash("sha256")
    .update(respuesta.cuerpo, "utf8")
    .digest("hex");
  const longitudTexto = respuesta.cuerpo.length;
  const parametros = extraerParametrosPlan(plan);

  const transicion = await ejecutarAccion({
    workspaceId: params.workspaceId,
    actionId: "agente.mensaje",
    mode: "commit",
    idempotencyKey: `wa:enviando:${idProveedor}:${tokenReclamo}`,
    usuario: { id: "agente", rol: "service_agent" },
    payload: {
      canal: "whatsapp",
      direccion: "saliente",
      rol: fila.rol,
      destinatarioHash: fila.destinatarioHash,
      idProveedor,
      estadoEntrega: "enviando",
      intencion: respuesta.intencionEfectiva,
      longitudTexto,
      hashRespuesta,
      enlaces: respuesta.enlaces,
      tokenReclamo,
      plantilla: respuesta.plantilla,
      versionPlantilla: respuesta.version,
      parametros,
      hechos: respuesta.hechos,
      cuerpoRenderizado: respuesta.cuerpo,
      usoModelo,
    },
  });

  if (!transicion.ok || transicion.decision === "bloqueado") {
    return {
      ok: false,
      status: 409,
      codigo: "CAS_PERDIDO",
      mensaje: "El CAS en_proceso → enviando perdió; no se debe enviar.",
    };
  }

  return {
    ok: true,
    status: 200,
    datos: {
      cuerpo: respuesta.cuerpo,
      intencionEfectiva: respuesta.intencionEfectiva,
      plantilla: respuesta.plantilla,
      version: respuesta.version,
      hechos: respuesta.hechos,
      enlaces: respuesta.enlaces,
      hashRespuesta,
      longitudTexto,
    },
  };
}
