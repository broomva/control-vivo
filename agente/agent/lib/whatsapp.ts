import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  invocarAccion,
  type OpcionesHttp,
  urlBaseControlVivo,
} from "./cliente";
import { enlaceMesa, enlacePublico, type VistaMesa } from "./enlaces";

export const ROLES_FUNCIONARIO_WA = [
  "coordinador",
  "ordenador",
  "aprobador",
  "receptor",
  "auditor",
] as const;

export type RolFuncionarioWa = (typeof ROLES_FUNCIONARIO_WA)[number];
export type RolWhatsApp = "publico" | RolFuncionarioWa;
export type AlcanceWhatsApp = "publico" | "funcionario";

/** Límites de tasa por conversación (ventana deslizante de 10 minutos). */
export const VENTANA_TASA_WA_MS = 10 * 60 * 1000;
export const LIMITE_WA_PUBLICO_POR_VENTANA = 6;
export const LIMITE_WA_FUNCIONARIO_POR_VENTANA = 20;

/** Ventana de servicio al cliente de WhatsApp Cloud API (24 horas). */
export const VENTANA_SERVICIO_WA_MS = 24 * 60 * 60 * 1000;

const HEX_64 = /^[0-9a-f]{64}$/i;
const URL_KAPSO_DEFECTO = "https://api.kapso.ai";
const VERSION_GRAPH_KAPSO = "v24.0";
const TIMEOUT_KAPSO_MS = 15_000;
const MAX_MENSAJES_VISTOS = 2_000;

export interface MensajeEntranteWhatsApp {
  idProveedor: string;
  remitenteCrudo: string;
  texto: string;
  phoneNumberId: string | null;
  marcaTiempoIso: string;
}

export interface ResolucionRolWhatsApp {
  alcance: AlcanceWhatsApp;
  rol: RolWhatsApp;
}

export interface EntradaVentana24h {
  /** Conservado solo en RAM del proceso; nunca entra a estado de sesión, logs ni BD. */
  destinoCrudo: string;
  rol: RolFuncionarioWa;
  ultimoEntranteMs: number;
}

/**
 * Normaliza un número telefónico o identificador BSUID antes de aplicar el
 * HMAC con clave, eliminando espacios y signos de formato telefónico.
 */
export function normalizarIdentificadorRemitente(valor: string): string {
  const limpio = valor.trim();
  if (/^[+\d\s().-]+$/u.test(limpio)) {
    return limpio.replace(/\D/gu, "");
  }
  return limpio;
}

/**
 * Calcula un hash HMAC-SHA256 con clave (`CONTROL_VIVO_WA_HASH_KEY`) del
 * número telefónico o identificador del remitente. El número crudo nunca sale
 * de la petición entrante hacia logs, estado de sesión, el modelo ni Control Vivo.
 */
export function hashDestinatario(
  remitenteCrudo: string,
  claveHash: string | undefined,
): string | null {
  const clave = claveHash?.trim();
  const normalizado = normalizarIdentificadorRemitente(remitenteCrudo);
  if (!clave || !normalizado) {
    return null;
  }
  return createHmac("sha256", clave).update(normalizado).digest("hex");
}

/**
 * Verifica la firma HMAC-SHA256 de Kapso (`X-Webhook-Signature`, hex sin prefijo)
 * sobre el cuerpo crudo exacto en tiempo constante (`timingSafeEqual`).
 * Documentación: https://docs.kapso.ai/docs/platform/webhooks/security
 */
export function verificarFirmaKapso(
  cuerpoCrudo: string | Uint8Array,
  firmaCabecera: string | null | undefined,
  secreto: string | undefined,
): boolean {
  const clave = secreto?.trim();
  const firma = firmaCabecera?.trim().toLowerCase();
  if (!clave || !firma || !HEX_64.test(firma)) {
    return false;
  }
  const esperado = createHmac("sha256", clave)
    .update(cuerpoCrudo)
    .digest("hex");
  const bufEsperado = Buffer.from(esperado, "hex");
  const bufRecibido = Buffer.from(firma, "hex");
  if (bufEsperado.length !== bufRecibido.length) {
    return false;
  }
  return timingSafeEqual(bufEsperado, bufRecibido);
}

/**
 * Analiza `CONTROL_VIVO_WA_FUNCIONARIOS` en formato `<hash64>:<rol>,<hash64>:<rol>`.
 * Nunca acepta números telefónicos sin hash ni el rol `service_agent`.
 */
export function parsearFuncionarios(
  valor: string | undefined,
): Map<string, RolFuncionarioWa> {
  const mapa = new Map<string, RolFuncionarioWa>();
  if (!valor) {
    return mapa;
  }
  const rolesValidos = new Set<string>(ROLES_FUNCIONARIO_WA);
  for (const entrada of valor.split(",")) {
    const limpia = entrada.trim();
    if (!limpia) {
      continue;
    }
    const [hashRaw, rolRaw, extra] = limpia.split(":");
    if (extra !== undefined || !hashRaw || !rolRaw) {
      continue;
    }
    const hash = hashRaw.trim().toLowerCase();
    const rol = rolRaw.trim();
    if (!HEX_64.test(hash) || !rolesValidos.has(rol)) {
      continue;
    }
    mapa.set(hash, rol as RolFuncionarioWa);
  }
  return mapa;
}

export function resolverRolWhatsApp(
  destinatarioHash: string,
  env: Record<string, string | undefined> = process.env,
): ResolucionRolWhatsApp {
  const mapa = parsearFuncionarios(env.CONTROL_VIVO_WA_FUNCIONARIOS);
  const rol = mapa.get(destinatarioHash.toLowerCase());
  if (rol) {
    return { alcance: "funcionario", rol };
  }
  return { alcance: "publico", rol: "publico" };
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === "object" && !Array.isArray(valor);
}

function extraerItemEntrante(
  item: unknown,
  phoneNumberIdFallback: string | null,
): MensajeEntranteWhatsApp | null {
  if (!esObjeto(item)) {
    return null;
  }
  const msg = item.message;
  if (!esObjeto(msg)) {
    return null;
  }
  if (msg.type !== "text") {
    return null;
  }
  const kapsoMeta = esObjeto(msg.kapso) ? msg.kapso : null;
  if (
    kapsoMeta &&
    typeof kapsoMeta.direction === "string" &&
    kapsoMeta.direction !== "inbound"
  ) {
    return null;
  }

  const idProveedor = typeof msg.id === "string" ? msg.id.trim() : "";
  const textoObjeto = esObjeto(msg.text) ? msg.text : null;
  const textoBody =
    typeof textoObjeto?.body === "string"
      ? textoObjeto.body.trim()
      : typeof kapsoMeta?.content === "string"
        ? kapsoMeta.content.trim()
        : "";

  const conv = esObjeto(item.conversation) ? item.conversation : null;
  const remitenteCrudo =
    typeof msg.from === "string" && msg.from.trim() !== ""
      ? msg.from.trim()
      : typeof conv?.phone_number === "string" &&
          conv.phone_number.trim() !== ""
        ? conv.phone_number.trim()
        : typeof conv?.business_scoped_user_id === "string" &&
            conv.business_scoped_user_id.trim() !== ""
          ? conv.business_scoped_user_id.trim()
          : "";

  if (!idProveedor || !textoBody || !remitenteCrudo) {
    return null;
  }

  const phoneNumberId =
    typeof item.phone_number_id === "string" &&
    item.phone_number_id.trim() !== ""
      ? item.phone_number_id.trim()
      : typeof conv?.phone_number_id === "string" &&
          conv.phone_number_id.trim() !== ""
        ? conv.phone_number_id.trim()
        : phoneNumberIdFallback;

  let marcaTiempoIso = new Date().toISOString();
  if (typeof msg.timestamp === "string" && /^\d+$/u.test(msg.timestamp)) {
    const segundos = Number(msg.timestamp);
    if (Number.isFinite(segundos) && segundos > 0) {
      marcaTiempoIso = new Date(segundos * 1000).toISOString();
    }
  }

  return {
    idProveedor,
    remitenteCrudo,
    texto: textoBody,
    phoneNumberId,
    marcaTiempoIso,
  };
}

/**
 * Extrae únicamente mensajes entrantes de texto desde un sobre v2 de Kapso
 * (tanto entregas individuales como por lotes `batch: true`). Ignora estados,
 * entregas salientes, multimedia y cualquier evento distinto de
 * `whatsapp.message.received`.
 */
export function extraerMensajesEntrantesKapso(
  cuerpo: unknown,
  eventoCabecera?: string | null,
): MensajeEntranteWhatsApp[] {
  if (!esObjeto(cuerpo)) {
    return [];
  }
  const evento =
    eventoCabecera?.trim() ||
    (typeof cuerpo.event === "string" ? cuerpo.event.trim() : "") ||
    (typeof cuerpo.type === "string" ? cuerpo.type.trim() : "");

  if (evento && evento !== "whatsapp.message.received") {
    return [];
  }

  const phoneNumberIdTop =
    typeof cuerpo.phone_number_id === "string" &&
    cuerpo.phone_number_id.trim() !== ""
      ? cuerpo.phone_number_id.trim()
      : null;

  if (cuerpo.batch === true && Array.isArray(cuerpo.data)) {
    const salida: MensajeEntranteWhatsApp[] = [];
    for (const item of cuerpo.data) {
      const parsed = extraerItemEntrante(item, phoneNumberIdTop);
      if (parsed) {
        salida.push(parsed);
      }
    }
    return salida;
  }

  const unico = extraerItemEntrante(cuerpo, phoneNumberIdTop);
  return unico ? [unico] : [];
}

/** Deduplicación en memoria acotada por id de mensaje del proveedor. */
export class RegistroMensajesVistos {
  private readonly vistos = new Set<string>();

  registrarSiNuevo(idProveedor: string): boolean {
    if (this.vistos.has(idProveedor)) {
      return false;
    }
    if (this.vistos.size >= MAX_MENSAJES_VISTOS) {
      const masViejo = this.vistos.values().next().value;
      if (masViejo !== undefined) {
        this.vistos.delete(masViejo);
      }
    }
    this.vistos.add(idProveedor);
    return true;
  }

  limpiar(): void {
    this.vistos.clear();
  }
}

/** Limitador de tasa por conversación (ventana deslizante de 10 minutos). */
export class LimitadorConversacionWa {
  private readonly marcas = new Map<string, number[]>();

  verificarYRegistrar(
    destinatarioHash: string,
    alcance: AlcanceWhatsApp,
    ahoraMs: number = Date.now(),
  ): { permitido: boolean; limite: number; restantes: number } {
    const limite =
      alcance === "funcionario"
        ? LIMITE_WA_FUNCIONARIO_POR_VENTANA
        : LIMITE_WA_PUBLICO_POR_VENTANA;
    const corte = ahoraMs - VENTANA_TASA_WA_MS;
    const previas = (this.marcas.get(destinatarioHash) ?? []).filter(
      (t) => t > corte,
    );
    if (previas.length >= limite) {
      this.marcas.set(destinatarioHash, previas);
      return { permitido: false, limite, restantes: 0 };
    }
    previas.push(ahoraMs);
    this.marcas.set(destinatarioHash, previas);
    return {
      permitido: true,
      limite,
      restantes: Math.max(0, limite - previas.length),
    };
  }

  limpiar(): void {
    this.marcas.clear();
  }
}

export function mensajeRechazoLimiteTasa(
  alcance: AlcanceWhatsApp,
  env: Record<string, string | undefined> = process.env,
): string {
  if (alcance === "funcionario") {
    return `Se alcanzó el límite de ${LIMITE_WA_FUNCIONARIO_POR_VENTANA} mensajes cada 10 minutos en WhatsApp para esta conversación. Puedes continuar la revisión directamente en la Mesa de Control: ${enlaceMesa("alertas", env)}`;
  }
  return `Se alcanzó el límite de ${LIMITE_WA_PUBLICO_POR_VENTANA} consultas cada 10 minutos por WhatsApp. Puedes consultar el seguimiento público en tiempo real aquí: ${enlacePublico("inicio", {}, env)}`;
}

/**
 * Registro en RAM (nunca persistido en estado de sesión, logs ni BD) de la
 * ventana de servicio de 24 horas para funcionarios verificados que han
 * escrito por WhatsApp, y control de 1 entrega proactiva por funcionario/ronda.
 */
export class RegistroVentana24h {
  private readonly entradas = new Map<string, EntradaVentana24h>();
  private readonly enviadosPorRonda = new Set<string>();

  registrarEntranteFuncionario(
    destinatarioHash: string,
    destinoCrudo: string,
    rol: RolFuncionarioWa,
    ahoraMs: number = Date.now(),
  ): void {
    this.entradas.set(destinatarioHash.toLowerCase(), {
      destinoCrudo,
      rol,
      ultimoEntranteMs: ahoraMs,
    });
  }

  obtenerEnVentana(
    destinatarioHash: string,
    ahoraMs: number = Date.now(),
  ): EntradaVentana24h | null {
    const entrada = this.entradas.get(destinatarioHash.toLowerCase());
    if (!entrada) {
      return null;
    }
    if (ahoraMs - entrada.ultimoEntranteMs >= VENTANA_SERVICIO_WA_MS) {
      return null;
    }
    return entrada;
  }

  marcarProactivoRonda(
    claveOcurrencia: string,
    destinatarioHash: string,
  ): boolean {
    const clave = `${claveOcurrencia}:${destinatarioHash.toLowerCase()}`;
    if (this.enviadosPorRonda.has(clave)) {
      return false;
    }
    if (this.enviadosPorRonda.size > 1_000) {
      this.enviadosPorRonda.clear();
    }
    this.enviadosPorRonda.add(clave);
    return true;
  }

  limpiar(): void {
    this.entradas.clear();
    this.enviadosPorRonda.clear();
  }
}

/** Instancias de proceso para el canal WhatsApp y la ronda programada. */
export const mensajesVistosWa = new RegistroMensajesVistos();
export const limitadorTasaWa = new LimitadorConversacionWa();
export const ventana24hWa = new RegistroVentana24h();

export function urlBaseKapso(
  env: Record<string, string | undefined> = process.env,
): string {
  const cruda = env.KAPSO_API_BASE_URL?.trim() || URL_KAPSO_DEFECTO;
  return cruda.replace(/\/+$/u, "");
}

export interface ResultadoEnvioKapso {
  ok: boolean;
  status: number;
  idProveedor: string | null;
  fueraDeVentana24h: boolean;
  error?: string;
}

/**
 * Envía un mensaje de texto por WhatsApp Cloud API a través de Kapso.
 * Endpoint oficial: `POST https://api.kapso.ai/meta/whatsapp/v24.0/{phoneNumberId}/messages`
 * con cabecera `X-API-Key`. Nunca devuelve ni imprime el número destino ni la clave.
 */
export async function enviarTextoKapso(params: {
  destinoCrudo: string;
  texto: string;
  phoneNumberId?: string | null;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<ResultadoEnvioKapso> {
  const env = params.env ?? process.env;
  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  const apiKey = env.KAPSO_API_KEY?.trim();
  const phoneNumberId =
    params.phoneNumberId?.trim() || env.KAPSO_PHONE_NUMBER_ID?.trim();

  if (!apiKey || !phoneNumberId) {
    return {
      ok: false,
      status: 0,
      idProveedor: null,
      fueraDeVentana24h: false,
      error: "Faltan KAPSO_API_KEY o KAPSO_PHONE_NUMBER_ID.",
    };
  }

  const url = `${urlBaseKapso(env)}/meta/whatsapp/${VERSION_GRAPH_KAPSO}/${encodeURIComponent(phoneNumberId)}/messages`;
  try {
    const resp = await fetchFn(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: params.destinoCrudo,
        type: "text",
        text: { body: params.texto },
      }),
      signal: AbortSignal.timeout(TIMEOUT_KAPSO_MS),
    });

    const textoResp = await resp.text();
    let cuerpo: Record<string, unknown> | null = null;
    try {
      cuerpo = textoResp
        ? (JSON.parse(textoResp) as Record<string, unknown>)
        : null;
    } catch {
      cuerpo = null;
    }

    if (!resp.ok) {
      const errObj = esObjeto(cuerpo?.error) ? cuerpo.error : null;
      const errCode = errObj?.code;
      const errMsg =
        typeof errObj?.message === "string" ? errObj.message : textoResp;
      const fueraDeVentana24h =
        errCode === 131047 ||
        /24.?hour|re-?engagement|outside.*window/iu.test(errMsg);
      return {
        ok: false,
        status: resp.status,
        idProveedor: null,
        fueraDeVentana24h,
        error: `Kapso respondió HTTP ${resp.status}.`,
      };
    }

    const mensajes = Array.isArray(cuerpo?.messages) ? cuerpo.messages : [];
    const primero = esObjeto(mensajes[0]) ? mensajes[0] : null;
    const idProveedor =
      typeof primero?.id === "string" && primero.id.trim() !== ""
        ? primero.id.trim()
        : null;

    return {
      ok: true,
      status: resp.status,
      idProveedor,
      fueraDeVentana24h: false,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      idProveedor: null,
      fueraDeVentana24h: false,
      error: "Error de red enviando mensaje a Kapso.",
    };
  }
}

export function extraerEnlacesDeTexto(texto: string): string[] {
  const encontrados =
    texto.match(
      /https?:\/\/[^\s<>()]+|\/(?:atlas|constancia|mesa)[^\s<>()]*/gu,
    ) ?? [];
  const unicos: string[] = [];
  for (const crudo of encontrados) {
    const limpio = crudo.replace(/[.,;:!?)\]]+$/u, "");
    if (limpio && limpio.length <= 300 && !unicos.includes(limpio)) {
      unicos.push(limpio);
    }
    if (unicos.length >= 10) {
      break;
    }
  }
  return unicos;
}

/**
 * Garantiza en código que toda respuesta saliente por WhatsApp incluya el
 * enlace acorde al rol (`/atlas` para público; `/mesa/alertas` para
 * funcionario), incluso si el modelo omitió la URL al final del texto.
 */
export function garantizarEnlaceEnRespuesta(
  texto: string,
  alcance: AlcanceWhatsApp,
  env: Record<string, string | undefined> = process.env,
): { texto: string; enlaces: string[] } {
  const base = urlBaseControlVivo(env);
  const actuales = extraerEnlacesDeTexto(texto);
  const cumplePublico = actuales.some(
    (e) =>
      /\/(?:atlas|constancia)/u.test(e) ||
      e === base ||
      e === `${base}/` ||
      e.startsWith(`${base}/?`),
  );
  const cumpleFuncionario = actuales.some((e) => /\/mesa/u.test(e));

  if (alcance === "publico" && !cumplePublico) {
    const enlace = enlacePublico("atlas", {}, env);
    const ajustado = `${texto.trim()}\nConsulta pública: ${enlace}`;
    return { texto: ajustado, enlaces: extraerEnlacesDeTexto(ajustado) };
  }

  if (alcance === "funcionario" && !cumpleFuncionario) {
    const enlace = enlaceMesa("alertas", env);
    const ajustado = `${texto.trim()}\nMesa de Control (requiere inicio de sesión): ${enlace}`;
    return { texto: ajustado, enlaces: extraerEnlacesDeTexto(ajustado) };
  }

  return { texto: texto.trim(), enlaces: actuales };
}

export function resumirAcotado(texto: string, max = 550): string {
  const limpio = texto.replace(/\s+/gu, " ").trim();
  if (!limpio) {
    return "Sin contenido.";
  }
  if (limpio.length <= max) {
    return limpio;
  }
  return `${limpio.slice(0, max - 1)}…`;
}

export interface ParamsRegistroMensaje {
  direccion: "entrante" | "saliente";
  rol: RolWhatsApp;
  destinatarioHash: string;
  resumen: string;
  enlaces: string[];
  idProveedor: string;
  estadoEntrega:
    | "recibido"
    | "enviado"
    | "fuera_de_ventana_24h"
    | "limite_tasa"
    | "error_envio";
  http?: OpcionesHttp;
}

/**
 * Registra cada mensaje entrante o saliente en la espina de Control Vivo
 * mediante `POST /api/actions/agente.mensaje` con idempotencia derivada de
 * `(direccion, idProveedor)` y únicamente el hash del destinatario.
 */
export async function registrarMensajeEnEspina(params: ParamsRegistroMensaje) {
  const hashId = createHash("sha256")
    .update(`${params.direccion}:${params.idProveedor}`)
    .digest("hex")
    .slice(0, 24);
  const idempotencyKey = `wa-msg-${params.direccion}-${hashId}`;

  return invocarAccion(
    {
      actionId: "agente.mensaje",
      mode: "commit",
      idempotencyKey,
      payload: {
        canal: "whatsapp",
        direccion: params.direccion,
        rol: params.rol,
        destinatarioHash: params.destinatarioHash.toLowerCase(),
        resumen: resumirAcotado(params.resumen, 550),
        enlaces: params.enlaces.slice(0, 10),
        idProveedor: params.idProveedor.slice(0, 160),
        estadoEntrega: params.estadoEntrega,
      },
    },
    params.http,
  );
}

export interface ResultadoEntregaProactiva {
  destinatarioHash: string;
  rol: RolFuncionarioWa;
  estado:
    | "enviado"
    | "fuera_de_ventana_24h"
    | "ya_enviado_en_ronda"
    | "error_envio";
  idProveedor: string | null;
}

/**
 * Entrega proactiva por ronda programada (Parte 3): envía a lo sumo un mensaje
 * por funcionario suscrito en `CONTROL_VIVO_WA_FUNCIONARIOS` que esté dentro
 * de la ventana de 24 horas de WhatsApp; fuera de ventana no envía nada y deja
 * registro auditable en `agente.mensaje` con `fuera_de_ventana_24h`.
 */
export async function entregarAlertaProactivaARonda(params: {
  claveOcurrencia: string;
  resumenCambio: string;
  vistaMesa?: VistaMesa;
  ventana?: RegistroVentana24h;
  ahoraMs?: number;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<ResultadoEntregaProactiva[]> {
  const env = params.env ?? process.env;
  const ahoraMs = params.ahoraMs ?? Date.now();
  const ventana = params.ventana ?? ventana24hWa;
  const funcionarios = parsearFuncionarios(env.CONTROL_VIVO_WA_FUNCIONARIOS);
  const enlace = enlaceMesa(params.vistaMesa ?? "alertas", env);
  const resultados: ResultadoEntregaProactiva[] = [];

  for (const [destinatarioHash, rol] of funcionarios.entries()) {
    if (
      !ventana.marcarProactivoRonda(params.claveOcurrencia, destinatarioHash)
    ) {
      resultados.push({
        destinatarioHash,
        rol,
        estado: "ya_enviado_en_ronda",
        idProveedor: null,
      });
      continue;
    }

    const enVentana = ventana.obtenerEnVentana(destinatarioHash, ahoraMs);
    const sufijoId = `${params.claveOcurrencia}:${destinatarioHash.slice(0, 16)}`;

    if (!enVentana) {
      const idLocal = `ventana24h:${sufijoId}`;
      await registrarMensajeEnEspina({
        direccion: "saliente",
        rol,
        destinatarioHash,
        resumen: `No se pudo entregar alerta proactiva fuera de la ventana de 24h de WhatsApp: ${resumirAcotado(params.resumenCambio, 400)}`,
        enlaces: [enlace],
        idProveedor: idLocal,
        estadoEntrega: "fuera_de_ventana_24h",
        http: { env, fetchImpl: params.fetchImpl },
      });
      resultados.push({
        destinatarioHash,
        rol,
        estado: "fuera_de_ventana_24h",
        idProveedor: idLocal,
      });
      continue;
    }

    const mensajeTexto = [
      resumirAcotado(params.resumenCambio, 380),
      `Revisa y gestiona en la Mesa de Control (requiere inicio de sesión): ${enlace}`,
    ].join("\n");
    const envio = await enviarTextoKapso({
      destinoCrudo: enVentana.destinoCrudo,
      texto: mensajeTexto,
      env,
      fetchImpl: params.fetchImpl,
    });

    const estadoEntrega = envio.ok
      ? "enviado"
      : envio.fueraDeVentana24h
        ? "fuera_de_ventana_24h"
        : "error_envio";
    const idProveedor = envio.idProveedor ?? `${estadoEntrega}:${sufijoId}`;

    await registrarMensajeEnEspina({
      direccion: "saliente",
      rol,
      destinatarioHash,
      resumen: envio.ok
        ? mensajeTexto
        : `Fallo al entregar alerta proactiva (${estadoEntrega}): ${resumirAcotado(params.resumenCambio, 380)}`,
      enlaces: [enlace],
      idProveedor,
      estadoEntrega,
      http: { env, fetchImpl: params.fetchImpl },
    });

    resultados.push({
      destinatarioHash,
      rol,
      estado: estadoEntrega,
      idProveedor,
    });
  }

  return resultados;
}
