import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { invocarAccion, type OpcionesHttp } from "./cliente";
import { enlaceMesa, enlacePublicoEstatico, type ParEnlace } from "./enlaces";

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

export type EstadoMensajeWhatsApp =
  | "recibido"
  | "en_proceso"
  | "enviando"
  | "respondido"
  | "rechazado_limite"
  | "fallido";

export type IntencionMensajeWhatsApp =
  | "consulta_publica"
  | "consulta_mesa"
  | "limite_tasa"
  | "mensaje_antiguo"
  | "arrendamiento_expirado"
  | "sin_respuesta"
  | "error_entrega";

/** Límites por conversación en ventana deslizante de 10 minutos (espejo del kernel). */
export const LIMITE_WA_PUBLICO_POR_VENTANA = 6;
export const LIMITE_WA_FUNCIONARIO_POR_VENTANA = 20;

/** Ventana máxima de antigüedad de un mensaje entrante (24 horas); más antiguo se registra pero no se responde. */
export const VENTANA_ANTIGUEDAD_MENSAJE_MS = 24 * 60 * 60 * 1000;

/** Duración por defecto del arrendamiento `en_proceso` de un worker (90 s). */
export const ARRENDAMIENTO_WORKER_MS = 90_000;

const KAPSO_API_BASE_POR_DEFECTO = "https://api.kapso.ai";
const VERSION_GRAPH_KAPSO = "v24.0";
const TIMEOUT_KAPSO_MS = 15_000;
const HASH_HEX_64 = /^[0-9a-f]{64}$/i;

export interface MensajeEntranteKapso {
  idProveedor: string;
  /** Número telefónico crudo: solo en RAM para enviar la respuesta por Kapso. */
  remitenteCrudo: string;
  texto: string;
  phoneNumberId: string | null;
  marcaProveedorMs: number;
}

export interface ResultadoEnvioKapso {
  ok: boolean;
  status: number;
  idProveedor: string | null;
  error?: string;
}

export interface ResultadoAdmisionWhatsApp {
  ok: boolean;
  status: number;
  duplicado: boolean;
  reclamable: boolean;
  permitidoPorCuota: boolean;
  debeEnviarAvisoLimite: boolean;
  estadoEntrega?: EstadoMensajeWhatsApp;
  error?: string;
}

export interface ResultadoReclamoWhatsApp {
  ok: boolean;
  reclamado: boolean;
  status: number;
  error?: string;
}

export interface ResultadoIntencionEnvioWhatsApp {
  ok: boolean;
  registrada: boolean;
  status: number;
  error?: string;
}

export interface ResultadoCierreWhatsApp {
  ok: boolean;
  status: number;
  error?: string;
}

/**
 * Normaliza un número telefónico a dígitos puros (E.164 sin '+') antes del hash.
 */
export function normalizarTelefono(crudo: string): string {
  return crudo.replace(/\D+/gu, "");
}

/**
 * Hash HMAC-SHA256 con clave secreta del entorno (`CONTROL_VIVO_WA_HASH_KEY`).
 * Identifica conversaciones sin almacenar ni registrar el número telefónico.
 */
export function hashDestinatario(
  telefonoCrudo: string,
  claveHash: string | undefined,
): string | null {
  const clave = claveHash?.trim();
  const normalizado = normalizarTelefono(telefonoCrudo);
  if (!clave || !normalizado) {
    return null;
  }
  return createHmac("sha256", clave).update(normalizado).digest("hex");
}

/**
 * Verifica la cabecera `X-Webhook-Signature` de Kapso v2 sobre los bytes exactos
 * del cuerpo HTTP (HMAC-SHA256 en hex minúscula, sin prefijo `sha256=`),
 * usando comparación en tiempo constante. Falla cerrada ante cualquier error.
 */
export function verificarFirmaKapso(
  cuerpoCrudo: Uint8Array | string,
  firmaCabecera: string | null | undefined,
  secreto: string | undefined,
): boolean {
  const secretoLimpio = secreto?.trim();
  const firmaLimpia = firmaCabecera?.trim();
  if (!secretoLimpio || !firmaLimpia) {
    return false;
  }
  if (!HASH_HEX_64.test(firmaLimpia)) {
    return false;
  }
  const esperada = createHmac("sha256", secretoLimpio)
    .update(cuerpoCrudo)
    .digest();
  const recibida = Buffer.from(firmaLimpia, "hex");
  if (esperada.length !== recibida.length) {
    return false;
  }
  return timingSafeEqual(esperada, recibida);
}

/** Indica si la marca de tiempo del mensaje supera la ventana máxima de antigüedad (24 h). */
export function esMensajeAntiguo(
  marcaProveedorMs: number,
  ahoraMs: number = Date.now(),
): boolean {
  return ahoraMs - marcaProveedorMs > VENTANA_ANTIGUEDAD_MENSAJE_MS;
}

function esRegistro(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === "object" && !Array.isArray(valor);
}

function parsearMarcaProveedorMs(valor: unknown, fallbackMs: number): number {
  if (typeof valor === "number" && Number.isFinite(valor) && valor > 0) {
    return valor < 1e12 ? Math.trunc(valor * 1000) : Math.trunc(valor);
  }
  if (typeof valor === "string" && /^\d+$/u.test(valor.trim())) {
    const n = Number(valor.trim());
    if (Number.isFinite(n) && n > 0) {
      return n < 1e12 ? Math.trunc(n * 1000) : Math.trunc(n);
    }
  }
  return fallbackMs;
}

function extraerUno(
  item: unknown,
  phoneNumberIdSuperior: string | null,
  ahoraMs: number,
): MensajeEntranteKapso | null {
  if (!esRegistro(item)) {
    return null;
  }
  const mensaje = esRegistro(item.message) ? item.message : null;
  if (!mensaje) {
    return null;
  }

  const tipo = typeof mensaje.type === "string" ? mensaje.type : null;
  if (tipo !== "text") {
    return null;
  }

  const kapso = esRegistro(mensaje.kapso) ? mensaje.kapso : null;
  if (kapso && typeof kapso.direction === "string") {
    if (kapso.direction !== "inbound") {
      return null;
    }
  }

  const idProveedor =
    typeof mensaje.id === "string" && mensaje.id.trim().length > 0
      ? mensaje.id.trim()
      : null;
  if (!idProveedor) {
    return null;
  }

  const conv = esRegistro(item.conversation) ? item.conversation : null;
  const remitenteCrudo =
    typeof mensaje.from === "string" && mensaje.from.trim().length > 0
      ? mensaje.from.trim()
      : conv &&
          typeof conv.phone_number === "string" &&
          conv.phone_number.trim().length > 0
        ? conv.phone_number.trim()
        : null;
  if (!remitenteCrudo) {
    return null;
  }

  const bloqueTexto = esRegistro(mensaje.text) ? mensaje.text : null;
  const texto =
    bloqueTexto && typeof bloqueTexto.body === "string"
      ? bloqueTexto.body.trim()
      : kapso && typeof kapso.content === "string"
        ? kapso.content.trim()
        : "";
  if (!texto) {
    return null;
  }

  const phoneNumberId =
    (typeof item.phone_number_id === "string" && item.phone_number_id.trim()) ||
    (conv &&
      typeof conv.phone_number_id === "string" &&
      conv.phone_number_id.trim()) ||
    phoneNumberIdSuperior ||
    null;

  return {
    idProveedor,
    remitenteCrudo,
    texto,
    phoneNumberId,
    marcaProveedorMs: parsearMarcaProveedorMs(mensaje.timestamp, ahoraMs),
  };
}

/**
 * Extrae únicamente mensajes entrantes de texto desde un webhook v2 de Kapso
 * (entrega individual o por lotes `batch: true`). Cualquier otro evento
 * (estados de entrega, multimedia, reacciones, salientes) se ignora.
 */
export function extraerMensajesEntrantesKapso(
  cuerpo: unknown,
  eventoCabecera?: string | null,
  ahoraMs: number = Date.now(),
): MensajeEntranteKapso[] {
  const evento = eventoCabecera?.trim();
  if (evento && evento !== "whatsapp.message.received") {
    return [];
  }
  if (!esRegistro(cuerpo)) {
    return [];
  }

  const tipoCuerpo = typeof cuerpo.type === "string" ? cuerpo.type.trim() : "";
  if (tipoCuerpo && tipoCuerpo !== "whatsapp.message.received") {
    return [];
  }

  const phoneNumberIdSuperior =
    typeof cuerpo.phone_number_id === "string" && cuerpo.phone_number_id.trim()
      ? cuerpo.phone_number_id.trim()
      : null;

  if (cuerpo.batch === true && Array.isArray(cuerpo.data)) {
    const lista: MensajeEntranteKapso[] = [];
    for (const entrada of cuerpo.data) {
      const m = extraerUno(entrada, phoneNumberIdSuperior, ahoraMs);
      if (m) {
        lista.push(m);
      }
    }
    return lista;
  }

  const uno = extraerUno(cuerpo, phoneNumberIdSuperior, ahoraMs);
  return uno ? [uno] : [];
}

/**
 * Parsea `CONTROL_VIVO_WA_FUNCIONARIOS` (formato `<hash64>:<rol>,<hash64>:<rol>`).
 * Nota de arquitectura: esta lista en entorno es el vínculo de demostración;
 * la vinculación durable corresponde a un registro de contacto en el kernel.
 * Solo acepta hashes hex de 64 caracteres y roles humanos válidos (nunca
 * `service_agent`, nunca números telefónicos crudos).
 */
export function parsearFuncionarios(
  valorEnv: string | undefined,
): Map<string, RolFuncionarioWa> {
  const mapa = new Map<string, RolFuncionarioWa>();
  if (!valorEnv?.trim()) {
    return mapa;
  }
  const rolesValidos = new Set<string>(ROLES_FUNCIONARIO_WA);
  for (const parte of valorEnv.split(",")) {
    const limpia = parte.trim();
    if (!limpia) {
      continue;
    }
    const [hashRaw, rolRaw] = limpia.split(":").map((s) => s.trim());
    if (!hashRaw || !rolRaw) {
      continue;
    }
    if (!HASH_HEX_64.test(hashRaw) || !rolesValidos.has(rolRaw)) {
      continue;
    }
    mapa.set(hashRaw.toLowerCase(), rolRaw as RolFuncionarioWa);
  }
  return mapa;
}

/**
 * Resuelve el rol exclusivamente a partir del hash firmado del remitente y la
 * lista de funcionarios en servidor. Todo remitente desconocido cae en público.
 */
export function resolverRolWhatsApp(
  destinatarioHash: string,
  env: Record<string, string | undefined> = process.env,
): { alcance: AlcanceWhatsApp; rol: RolWhatsApp } {
  const funcionarios = parsearFuncionarios(env.CONTROL_VIVO_WA_FUNCIONARIOS);
  const rol = funcionarios.get(destinatarioHash.toLowerCase());
  if (rol) {
    return { alcance: "funcionario", rol };
  }
  return { alcance: "publico", rol: "publico" };
}

export function mensajeRechazoLimiteTasa(
  alcance: AlcanceWhatsApp,
  env: Record<string, string | undefined> = process.env,
): {
  texto: string;
  enlaces: string[];
  paresAuditables: ParEnlace[];
  hashRespuesta: string;
} {
  if (alcance === "funcionario") {
    const enlace = enlaceMesa("alertas", env);
    const texto = `Se alcanzó el límite de ${LIMITE_WA_FUNCIONARIO_POR_VENTANA} mensajes cada 10 minutos en WhatsApp para esta conversación. Puedes continuar la revisión directamente en la Mesa de Control (requiere inicio de sesión): ${enlace}`;
    return {
      texto,
      enlaces: [enlace],
      paresAuditables: [{ kind: "mesa_alertas", key: null }],
      hashRespuesta: createHash("sha256").update(texto, "utf8").digest("hex"),
    };
  }
  const enlace = enlacePublicoEstatico("inicio", env);
  const texto = `Se alcanzó el límite de ${LIMITE_WA_PUBLICO_POR_VENTANA} consultas cada 10 minutos por WhatsApp. Puedes consultar el seguimiento público en tiempo real aquí: ${enlace}`;
  return {
    texto,
    enlaces: [enlace],
    paresAuditables: [{ kind: "inicio", key: null }],
    hashRespuesta: createHash("sha256").update(texto, "utf8").digest("hex"),
  };
}

export function urlBaseKapso(
  env: Record<string, string | undefined> = process.env,
): string {
  const cruda = env.KAPSO_API_BASE_URL?.trim();
  const base = cruda && cruda.length > 0 ? cruda : KAPSO_API_BASE_POR_DEFECTO;
  return base.replace(/\/+$/u, "");
}

/**
 * Envía un mensaje de texto saliente a través del proxy Graph de Kapso.
 * `KAPSO_PHONE_NUMBER_ID` se lee siempre del entorno (o del sobre del webhook).
 * Nunca incluye la clave API ni el número telefónico en el resultado o errores.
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
      const bloqueErr =
        cuerpo && esRegistro(cuerpo.error) ? cuerpo.error : null;
      const codigoErr =
        bloqueErr &&
        (typeof bloqueErr.code === "number" ||
          typeof bloqueErr.code === "string")
          ? String(bloqueErr.code)
          : String(resp.status);
      return {
        ok: false,
        status: resp.status,
        idProveedor: null,
        error: `Kapso rechazó el envío (código ${codigoErr}).`,
      };
    }

    let idProveedor: string | null = null;
    if (
      cuerpo &&
      Array.isArray(cuerpo.messages) &&
      cuerpo.messages.length > 0
    ) {
      const primero = cuerpo.messages[0];
      if (esRegistro(primero) && typeof primero.id === "string") {
        idProveedor = primero.id;
      }
    }

    return {
      ok: true,
      status: resp.status,
      idProveedor,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      idProveedor: null,
      error:
        err instanceof Error
          ? `Fallo de red hacia Kapso: ${err.name}`
          : "Fallo de red hacia Kapso.",
    };
  }
}

/**
 * Admite un mensaje entrante de WhatsApp o verifica si un redelivery es
 * reclamable en `agente_mensajes` a través del kernel. Usa una llave de intento
 * nueva para que la máquina de estados durable (y no un caché viejo de
 * `idempotency_keys`) decida entre duplicado y reclamo tras caída de worker.
 */
export async function admitirMensajeWhatsApp(params: {
  rol: RolWhatsApp;
  destinatarioHash: string;
  idProveedor: string;
  intencion: IntencionMensajeWhatsApp;
  longitudTexto: number;
  marcaProveedorMs: number;
  http?: OpcionesHttp;
}): Promise<ResultadoAdmisionWhatsApp> {
  const respuesta = await invocarAccion(
    {
      actionId: "agente.mensaje",
      mode: "commit",
      idempotencyKey: `wa:admitir:${params.idProveedor}:${randomUUID()}`,
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: params.rol,
        destinatarioHash: params.destinatarioHash,
        idProveedor: params.idProveedor,
        estadoEntrega: "recibido",
        intencion: params.intencion,
        longitudTexto: params.longitudTexto,
        enlaces: [],
        marcaProveedorMs: params.marcaProveedorMs,
      },
    },
    params.http,
  );

  if (!respuesta.ok || !respuesta.datos) {
    return {
      ok: false,
      status: respuesta.status,
      duplicado: false,
      reclamable: false,
      permitidoPorCuota: false,
      debeEnviarAvisoLimite: false,
      error:
        respuesta.error?.mensaje ??
        "No se pudo admitir el mensaje en el kernel.",
    };
  }

  const cuerpo = respuesta.datos as Record<string, unknown>;
  if (cuerpo.ok !== true) {
    return {
      ok: false,
      status: respuesta.status,
      duplicado: false,
      reclamable: false,
      permitidoPorCuota: false,
      debeEnviarAvisoLimite: false,
      error: "El kernel rechazó la admisión del mensaje.",
    };
  }

  const datos = esRegistro(cuerpo.datos) ? cuerpo.datos : {};
  const duplicado = datos.duplicado === true;
  if (duplicado) {
    return {
      ok: true,
      status: respuesta.status,
      duplicado: true,
      reclamable: false,
      permitidoPorCuota: false,
      debeEnviarAvisoLimite: false,
      estadoEntrega:
        typeof datos.estadoEntrega === "string"
          ? (datos.estadoEntrega as EstadoMensajeWhatsApp)
          : undefined,
    };
  }

  return {
    ok: true,
    status: respuesta.status,
    duplicado: false,
    reclamable: datos.reclamable === true,
    permitidoPorCuota: datos.permitidoPorCuota === true,
    debeEnviarAvisoLimite: datos.debeEnviarAvisoLimite === true,
    estadoEntrega:
      typeof datos.estadoEntrega === "string"
        ? (datos.estadoEntrega as EstadoMensajeWhatsApp)
        : "recibido",
  };
}

/**
 * Reclama el arrendamiento `en_proceso` de un mensaje admitido o vencido por
 * compare-and-set en SQL. Si otro worker ganó la carrera, devuelve
 * `{ ok: true, reclamado: false }`.
 */
export async function reclamarMensajeWhatsApp(params: {
  rol: RolWhatsApp;
  destinatarioHash: string;
  idProveedor: string;
  intencion: IntencionMensajeWhatsApp;
  longitudTexto: number;
  tokenReclamo: string;
  arrendamientoMs?: number;
  http?: OpcionesHttp;
}): Promise<ResultadoReclamoWhatsApp> {
  const respuesta = await invocarAccion(
    {
      actionId: "agente.mensaje",
      mode: "commit",
      idempotencyKey: `wa:reclamar:${params.idProveedor}:${params.tokenReclamo}`,
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: params.rol,
        destinatarioHash: params.destinatarioHash,
        idProveedor: params.idProveedor,
        estadoEntrega: "en_proceso",
        intencion: params.intencion,
        longitudTexto: params.longitudTexto,
        enlaces: [],
        tokenReclamo: params.tokenReclamo,
        arrendamientoMs: params.arrendamientoMs ?? ARRENDAMIENTO_WORKER_MS,
      },
    },
    params.http,
  );

  // `bloqueado` con TRANSICION_NO_PERMITIDA viene como HTTP 422 / ok: false con decision: "bloqueado"
  const cuerpo = (respuesta.datos ?? null) as Record<string, unknown> | null;
  if (cuerpo && cuerpo.decision === "bloqueado") {
    return { ok: true, reclamado: false, status: respuesta.status };
  }

  if (!respuesta.ok || !cuerpo || cuerpo.ok !== true) {
    return {
      ok: false,
      reclamado: false,
      status: respuesta.status,
      error: respuesta.error?.mensaje ?? "Error reclamando arrendamiento.",
    };
  }

  const datos = esRegistro(cuerpo.datos) ? cuerpo.datos : {};
  return {
    ok: true,
    reclamado: datos.reclamado === true,
    status: respuesta.status,
  };
}

/**
 * M4: registra la intención de envío (`estadoEntrega: "enviando"`) en
 * PostgreSQL vía CAS ANTES de invocar el proveedor HTTP (Kapso). Si falla o
 * el CAS la rechaza, el canal NO debe invocar a Kapso.
 */
export async function registrarIntencionEnvioWhatsApp(params: {
  rol: RolWhatsApp;
  destinatarioHash: string;
  idProveedor: string;
  intencion: IntencionMensajeWhatsApp;
  longitudTexto: number;
  hashRespuesta: string;
  enlaces: ParEnlace[];
  tokenReclamo: string;
  arrendamientoMs?: number;
  http?: OpcionesHttp;
}): Promise<ResultadoIntencionEnvioWhatsApp> {
  const respuesta = await invocarAccion(
    {
      actionId: "agente.mensaje",
      mode: "commit",
      idempotencyKey: `wa:enviando:${params.idProveedor}:${params.tokenReclamo}`,
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: params.rol,
        destinatarioHash: params.destinatarioHash,
        idProveedor: params.idProveedor,
        estadoEntrega: "enviando",
        intencion: params.intencion,
        longitudTexto: params.longitudTexto,
        hashRespuesta: params.hashRespuesta,
        enlaces: params.enlaces.slice(0, 10),
        tokenReclamo: params.tokenReclamo,
        arrendamientoMs: params.arrendamientoMs ?? ARRENDAMIENTO_WORKER_MS,
      },
    },
    params.http,
  );

  const cuerpo = (respuesta.datos ?? null) as Record<string, unknown> | null;
  if (cuerpo && cuerpo.decision === "bloqueado") {
    return { ok: true, registrada: false, status: respuesta.status };
  }

  if (!respuesta.ok || !cuerpo || cuerpo.ok !== true) {
    return {
      ok: false,
      registrada: false,
      status: respuesta.status,
      error:
        respuesta.error?.mensaje ??
        "No se pudo registrar la intención de envío.",
    };
  }

  const datos = esRegistro(cuerpo.datos) ? cuerpo.datos : {};
  return {
    ok: true,
    registrada: datos.intencionEnvioRegistrada === true,
    status: respuesta.status,
  };
}

/**
 * Transiciona un mensaje a estado terminal (`respondido`, `fallido` o
 * `rechazado_limite`) por compare-and-set en el kernel. Solo envía pares
 * `(kind, key)`, longitud y SHA-256 de la respuesta (cero texto libre).
 */
export async function cerrarMensajeWhatsApp(params: {
  rol: RolWhatsApp;
  destinatarioHash: string;
  idProveedor: string;
  estadoEntrega: "respondido" | "fallido" | "rechazado_limite";
  intencion: IntencionMensajeWhatsApp;
  longitudTexto: number;
  enlaces: ParEnlace[];
  hashRespuesta?: string;
  idSalidaProveedor?: string;
  tokenReclamo?: string;
  http?: OpcionesHttp;
}): Promise<ResultadoCierreWhatsApp> {
  const payload: Record<string, unknown> = {
    canal: "whatsapp",
    direccion: "saliente",
    rol: params.rol,
    destinatarioHash: params.destinatarioHash,
    idProveedor: params.idProveedor,
    estadoEntrega: params.estadoEntrega,
    intencion: params.intencion,
    longitudTexto: params.longitudTexto,
    enlaces: params.enlaces.slice(0, 10),
  };
  if (params.hashRespuesta) {
    payload.hashRespuesta = params.hashRespuesta;
  }
  if (params.idSalidaProveedor) {
    payload.idSalidaProveedor = params.idSalidaProveedor;
  }
  if (params.tokenReclamo) {
    payload.tokenReclamo = params.tokenReclamo;
  }

  const respuesta = await invocarAccion(
    {
      actionId: "agente.mensaje",
      mode: "commit",
      idempotencyKey: `wa:cerrar:${params.estadoEntrega}:${params.idProveedor}:${params.tokenReclamo ?? randomUUID()}`,
      payload,
    },
    params.http,
  );

  if (!respuesta.ok || !respuesta.datos) {
    return {
      ok: false,
      status: respuesta.status,
      error:
        respuesta.error?.mensaje ?? "No se pudo cerrar la traza del mensaje.",
    };
  }

  const cuerpo = respuesta.datos as Record<string, unknown>;
  if (cuerpo.ok !== true) {
    return {
      ok: false,
      status: respuesta.status,
      error: "El kernel rechazó el cierre del mensaje.",
    };
  }

  return { ok: true, status: respuesta.status };
}
