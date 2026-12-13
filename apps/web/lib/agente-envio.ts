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

const ROLES_CONOCIDOS = new Set<RolMensajeAgente>([
  "publico",
  "coordinador",
  "ordenador",
  "aprobador",
  "receptor",
  "auditor",
]);

/**
 * Contrato estructural de `responderAgente` exportado desde `apps/web/lib/agente`
 * (PR #54). Acepta cualquier campo adicional que devuelva `responderAgente`
 * (por ejemplo `segmentos`) y los guarda todos en `traza_respuesta` sin elegir
 * un subconjunto.
 *
 * La ruta HTTP `apps/web/app/api/agente/envio/route.ts` reutilizará directamente
 * `exigirAgente`, `urlBaseDelServidor` (de `apps/web/app/api/agente/compartido.ts`)
 * y `responderAgente` (de `@/lib/agente`) en cuanto #54 aterrice en `main`.
 */
export interface RespuestaRenderizadaAgente extends Record<string, unknown> {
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
    /** Rol tal cual quedó guardado en `agente_mensajes`, sin mapear ni sustituir. */
    rol: string;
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
      datos: RespuestaRenderizadaAgente & {
        hashRespuesta: string;
        longitudTexto: number;
      };
    }
  | {
      ok: false;
      status: 400 | 409 | 500 | 503;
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

function rolParaAuditoriaKernel(rolGuardado: string): RolMensajeAgente {
  return ROLES_CONOCIDOS.has(rolGuardado as RolMensajeAgente)
    ? (rolGuardado as RolMensajeAgente)
    : "publico";
}

/**
 * Núcleo de `POST /api/agente/envio`:
 * 1. Valida `{ idProveedor, tokenReclamo, plan, usoModelo }` (nunca acepta `rol`).
 * 2. Lee la fila admitida en PostgreSQL y exige `estado === "en_proceso"` con
 *    el mismo `tokenReclamo` (si no, `409`).
 * 3. Si falta URL pública (`urlBase === null`, devuelto por el helper de L3),
 *    cierra la fila en `fallido` por CAS y responde `503 SIN_URL_PUBLICA` sin
 *    llamar a `responderAgente` ni al proveedor.
 * 4. Llama en proceso a `responderAgente({ urlBase }, { workspaceId, rol: fila.rol, plan })`
 *    pasando `fila.rol` tal como está guardado (sin mapear ni sustituir).
 * 5. Mueve `en_proceso → enviando` por CAS guardando `cuerpoRenderizado`,
 *    `hashRespuesta`, `longitudTexto` y todos los campos devueltos por
 *    `responderAgente` (`trazaRespuesta`, sin elegir un subconjunto). Si el CAS
 *    pierde, responde `409` y el agente no envía nada.
 */
export async function prepararEnvioAgente(
  deps: DependenciasPrepararEnvio,
  params: {
    workspaceId: string;
    urlBase: string | null;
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

  // Sin URL pública configurada: cerrar la fila en `fallido` sin invocar render ni proveedor.
  if (!params.urlBase) {
    await ejecutarAccion({
      workspaceId: params.workspaceId,
      actionId: "agente.mensaje",
      mode: "commit",
      idempotencyKey: `wa:sin-url:${idProveedor}:${tokenReclamo}`,
      usuario: { id: "agente", rol: "service_agent" },
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: rolParaAuditoriaKernel(fila.rol),
        destinatarioHash: fila.destinatarioHash,
        idProveedor,
        estadoEntrega: "fallido",
        intencion: "error_entrega",
        longitudTexto: 0,
        enlaces: [],
        tokenReclamo,
      },
    });
    return {
      ok: false,
      status: 503,
      codigo: "SIN_URL_PUBLICA",
      mensaje:
        "No hay URL pública configurada para construir los enlaces del agente.",
    };
  }

  // El rol se entrega tal cual está persistido en `agente_mensajes`, sin mapear ni defaultear.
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
  const trazaCompleta: Record<string, unknown> = { ...respuesta };

  const transicion = await ejecutarAccion({
    workspaceId: params.workspaceId,
    actionId: "agente.mensaje",
    mode: "commit",
    idempotencyKey: `wa:enviando:${idProveedor}:${tokenReclamo}`,
    usuario: { id: "agente", rol: "service_agent" },
    payload: {
      canal: "whatsapp",
      direccion: "saliente",
      rol: rolParaAuditoriaKernel(fila.rol),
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
      trazaRespuesta: trazaCompleta,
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
      ...respuesta,
      hashRespuesta,
      longitudTexto,
    },
  };
}
