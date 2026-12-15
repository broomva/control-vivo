import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  EstadoMensajeAgente,
  IntencionMensajeAgente,
  TipoEnlaceAgente,
} from "@control-vivo/ontology";
import type { Catalogo, Plan } from "./clasificador";
import {
  construirCabeceras,
  invocarAccion,
  leerLectura,
  urlBaseControlVivo,
} from "./cliente";
import { estadoPresupuesto } from "./consumo";

export type RolWhatsApp =
  | "publico"
  | "coordinador"
  | "ordenador"
  | "aprobador"
  | "receptor"
  | "auditor";

export type AlcanceWhatsApp = "publico" | "funcionario";

export type EstadoMensajeWhatsApp = EstadoMensajeAgente;
export type IntencionMensajeWhatsApp = IntencionMensajeAgente;

export interface EnlaceAgente {
  kind: TipoEnlaceAgente;
  key: string | null;
}

/** Límites por conversación en ventana deslizante de 10 minutos (espejo del kernel). */
export const LIMITE_WA_PUBLICO_POR_VENTANA = 6;
export const LIMITE_WA_FUNCIONARIO_POR_VENTANA = 20;

/** Ventana de servicio de WhatsApp: 24 horas desde el último mensaje entrante. */
export const VENTANA_SERVICIO_WA_MS = 24 * 60 * 60 * 1000;

/** TTL del arrendamiento en proceso por worker (90 s). */
export const ARRENDAMIENTO_WORKER_MS = 90_000;

const TIMEOUT_KAPSO_MS = 15_000;
const TIMEOUT_ENVIO_SERVIDOR_MS = 15_000;
const TTL_CACHE_CATALOGO_MS = 60_000;

export interface MensajeEntranteKapso {
  idProveedor: string;
  /** Número crudo en memoria local SOLO para responder por Kapso; nunca sale a logs, modelo, auth ni espina. */
  remitenteCrudo: string;
  texto: string;
  marcaProveedorMs: number | null;
  phoneNumberId?: string;
  respuestaA?: string;
  /** Cita un mensaje (trae id o remitente citado) sin un id usable: no vale como «sin cita». */
  citaInvalida?: true;
}

export interface ResultadoAdmisionWhatsApp {
  ok: boolean;
  duplicado: boolean;
  reclamable: boolean;
  permitidoPorCuota: boolean;
  debeEnviarAvisoLimite: boolean;
  presupuestoModeloDisponible: boolean;
  estadoEntrega?: EstadoMensajeWhatsApp;
  status: number;
  error?: string;
}

export interface ResultadoReclamoWhatsApp {
  ok: boolean;
  reclamado: boolean;
  status: number;
  error?: string;
}

export interface ResultadoPreparacionEnvioHttp {
  ok: boolean;
  conflicto409: boolean;
  sinUrlPublica503: boolean;
  status: number;
  datos?: {
    cuerpo: string;
    intencionEfectiva: IntencionMensajeWhatsApp;
    plantilla: string;
    version: string;
    hashRespuesta: string;
    longitudTexto: number;
    enlaces: EnlaceAgente[];
  };
  error?: string;
}

export interface ResultadoEnvioConversacionalHttp {
  ok: boolean;
  guardaRechazada422: boolean;
  conflicto409: boolean;
  sinUrlPublica503: boolean;
  status: number;
  notaCorreccion?: string;
  reintentoHasta?: number;
  violaciones?: Array<{ codigo: string; detalle: string }>;
  datos?: {
    partes: string[];
    cuerpo: string;
    intencionEfectiva: IntencionMensajeWhatsApp;
    enlaces: EnlaceAgente[];
    hashRespuesta: string;
    longitudTexto: number;
  };
  error?: string;
}

export interface ResultadoCierreWhatsApp {
  ok: boolean;
  status: number;
  error?: string;
}

export interface ResultadoEnvioKapso {
  ok: boolean;
  /** `enviado` (2xx), `rechazado` (4xx determinista → fallido), `incierto` (5xx/red/timeout → entrega_incierta). */
  estado: "enviado" | "rechazado" | "incierto";
  status: number;
  idProveedor: string | null;
  error?: string;
}

interface OpcionesHttp {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

const cacheCatalogo = new Map<
  string,
  { catalogo: Catalogo; expiraMs: number }
>();

/** Limpia la caché de catálogo en pruebas. */
export function limpiarCacheCatalogoWhatsApp(): void {
  cacheCatalogo.clear();
}

const ROLES_FUNCIONARIO = new Set<RolWhatsApp>([
  "coordinador",
  "ordenador",
  "aprobador",
  "receptor",
  "auditor",
]);

function esRegistro(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === "object" && !Array.isArray(valor);
}

/** Normaliza un número telefónico a solo dígitos sin signos ni espacios. */
export function normalizarTelefonoDigitos(telefono: string): string {
  return telefono.replace(/\D+/g, "");
}

/**
 * Calcula un hash SHA-256 con clave HMAC del número telefónico normalizado.
 * El número crudo jamás entra a la espina, sesiones, estado ni logs.
 */
export function hashDestinatario(
  telefonoCrudo: string,
  clave: string | undefined,
): string | null {
  const digitos = normalizarTelefonoDigitos(telefonoCrudo);
  const claveLimpia = clave?.trim();
  if (!digitos || !claveLimpia) {
    return null;
  }
  return createHmac("sha256", claveLimpia)
    .update(digitos, "utf8")
    .digest("hex");
}

/**
 * Verifica la cabecera `X-Webhook-Signature` de Kapso (HMAC-SHA256 hex en
 * tiempo constante) sobre los bytes crudos exactos del cuerpo HTTP.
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
  const hexRecibido = firmaLimpia.replace(/^sha256=/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hexRecibido)) {
    return false;
  }
  const esperado = createHmac("sha256", secretoLimpio)
    .update(cuerpoCrudo)
    .digest();
  const recibido = Buffer.from(hexRecibido, "hex");
  if (esperado.length !== recibido.length) {
    return false;
  }
  return timingSafeEqual(esperado, recibido);
}

/**
 * Parsea `CONTROL_VIVO_WA_FUNCIONARIOS` en formato `hash1:rol1,hash2:rol2`.
 * Solo hashes SHA-256 válidos y roles de Mesa conocidos se aceptan.
 */
export function parsearListaFuncionarios(
  valorEnv: string | undefined,
): Map<string, RolWhatsApp> {
  const mapa = new Map<string, RolWhatsApp>();
  if (!valorEnv) {
    return mapa;
  }
  for (const entrada of valorEnv.split(",")) {
    const limpia = entrada.trim();
    if (!limpia) continue;
    const [hashRaw, rolRaw] = limpia.split(":").map((s) => s.trim());
    if (!hashRaw || !rolRaw) continue;
    const hash = hashRaw.toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(hash)) continue;
    if (ROLES_FUNCIONARIO.has(rolRaw as RolWhatsApp)) {
      mapa.set(hash, rolRaw as RolWhatsApp);
    }
  }
  return mapa;
}

export function resolverRolWhatsApp(
  destinatarioHash: string,
  env: Record<string, string | undefined> = process.env,
): { alcance: AlcanceWhatsApp; rol: RolWhatsApp } {
  const mapa = parsearListaFuncionarios(env.CONTROL_VIVO_WA_FUNCIONARIOS);
  const rolFuncionario = mapa.get(destinatarioHash.toLowerCase());
  if (rolFuncionario) {
    return { alcance: "funcionario", rol: rolFuncionario };
  }
  return { alcance: "publico", rol: "publico" };
}

function parsearMarcaTiempoMs(valor: unknown): number | null {
  if (typeof valor === "number" && Number.isFinite(valor) && valor > 0) {
    return valor < 1e12 ? Math.round(valor * 1000) : Math.round(valor);
  }
  if (typeof valor === "string" && valor.trim() !== "") {
    const num = Number(valor);
    if (Number.isFinite(num) && num > 0) {
      return num < 1e12 ? Math.round(num * 1000) : Math.round(num);
    }
    const parsed = Date.parse(valor);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return null;
}

/** Tolerancia máxima de desfase de reloj hacia el futuro (5 minutos). */
export const TOLERANCIA_FUTURO_WA_MS = 5 * 60 * 1000;

/**
 * Indica si la marca temporal del proveedor ya superó la ventana de 24 horas,
 * está en el futuro (> 5 min de desfase) o es desconocida/inválida (`null`,
 * NaN o <= 0): en cualquiera de esos casos falla cerrado y rechaza el mensaje.
 */
export function esMensajeAntiguo(
  marcaProveedorMs: number | null | undefined,
  ahoraMs: number = Date.now(),
): boolean {
  if (
    typeof marcaProveedorMs !== "number" ||
    !Number.isFinite(marcaProveedorMs) ||
    marcaProveedorMs <= 0
  ) {
    return true;
  }
  if (marcaProveedorMs > ahoraMs + TOLERANCIA_FUTURO_WA_MS) {
    return true;
  }
  return ahoraMs - marcaProveedorMs > VENTANA_SERVICIO_WA_MS;
}

/**
 * Extrae únicamente mensajes entrantes de texto desde un webhook v2 de Kapso
 * (evento `whatsapp.message.received`, tanto simple como en lote `batch`).
 */
export function extraerMensajesEntrantesKapso(
  cuerpo: unknown,
  eventoCabecera: string | null | undefined,
): MensajeEntranteKapso[] {
  if (!esRegistro(cuerpo)) {
    return [];
  }

  const evento =
    (typeof cuerpo.event === "string" ? cuerpo.event : null) ??
    eventoCabecera ??
    null;

  if (evento && evento !== "whatsapp.message.received") {
    return [];
  }

  const elementos: unknown[] =
    cuerpo.batch === true && Array.isArray(cuerpo.data)
      ? cuerpo.data
      : [cuerpo];

  const mensajes: MensajeEntranteKapso[] = [];

  for (const item of elementos) {
    if (!esRegistro(item)) continue;
    const msg = esRegistro(item.message) ? item.message : null;
    if (!msg) continue;

    const kapsoMeta = esRegistro(msg.kapso) ? msg.kapso : null;
    if (
      kapsoMeta &&
      typeof kapsoMeta.direction === "string" &&
      kapsoMeta.direction !== "inbound"
    ) {
      continue;
    }

    if (msg.type !== "text") {
      continue;
    }

    const idProveedor = typeof msg.id === "string" ? msg.id.trim() : "";
    const textObj = esRegistro(msg.text) ? msg.text : null;
    const texto = typeof textObj?.body === "string" ? textObj.body.trim() : "";
    const conv = esRegistro(item.conversation) ? item.conversation : null;
    const remitenteCrudo =
      (typeof msg.from === "string" && msg.from.trim()) ||
      (typeof conv?.phone_number === "string" && conv.phone_number.trim()) ||
      "";
    const phoneNumberId =
      (typeof item.phone_number_id === "string" &&
        item.phone_number_id.trim()) ||
      (typeof conv?.phone_number_id === "string" &&
        conv.phone_number_id.trim()) ||
      undefined;

    if (!idProveedor || !texto || !remitenteCrudo) {
      continue;
    }

    const marcaProveedorMs = parsearMarcaTiempoMs(msg.timestamp);
    const contexto = esRegistro(msg.context) ? msg.context : null;
    const respuestaA =
      typeof contexto?.id === "string" ? contexto.id.trim() : "";
    const citaValida = respuestaA.length > 0 && respuestaA.length <= 160;
    mensajes.push({
      idProveedor,
      remitenteCrudo,
      texto,
      marcaProveedorMs,
      phoneNumberId,
      ...(citaValida
        ? { respuestaA }
        : contexto && ("id" in contexto || "from" in contexto)
          ? { citaInvalida: true as const }
          : {}),
    });
  }

  return mensajes;
}

/**
 * Obtiene el catálogo cerrado de intenciones y claves vigentes desde el
 * servidor (`GET /api/agente/catalogo?rol=`, PR #54) con caché breve por rol.
 */
export async function obtenerCatalogoWhatsApp(
  rol: RolWhatsApp,
  opciones: OpcionesHttp & { usarCache?: boolean } = {},
): Promise<{
  ok: boolean;
  catalogo?: Catalogo;
  status: number;
  error?: string;
}> {
  const ahora = Date.now();
  const usarCache = opciones.usarCache !== false;
  if (usarCache) {
    const enCache = cacheCatalogo.get(rol);
    if (enCache && enCache.expiraMs > ahora) {
      return { ok: true, catalogo: enCache.catalogo, status: 200 };
    }
  }

  const resp = await leerLectura<Catalogo>(
    "/api/agente/catalogo",
    { rol },
    opciones,
  );
  if (!resp.ok || !resp.datos || !Array.isArray(resp.datos.intenciones)) {
    return {
      ok: false,
      status: resp.status,
      error: resp.error?.mensaje ?? "No se pudo leer el catálogo del agente.",
    };
  }

  if (usarCache) {
    cacheCatalogo.set(rol, {
      catalogo: resp.datos,
      expiraMs: ahora + TTL_CACHE_CATALOGO_MS,
    });
  }
  return { ok: true, catalogo: resp.datos, status: resp.status };
}

/**
 * Admite un mensaje entrante en PostgreSQL (`agente_mensajes`) vía
 * `POST /api/actions/agente.mensaje`.
 */
export async function admitirMensajeWhatsApp(params: {
  rol: RolWhatsApp;
  destinatarioHash: string;
  idProveedor: string;
  intencion: IntencionMensajeWhatsApp;
  longitudTexto: number;
  marcaProveedorMs: number | null;
  http?: OpcionesHttp;
}): Promise<ResultadoAdmisionWhatsApp> {
  const respuesta = await invocarAccion(
    {
      actionId: "agente.mensaje",
      mode: "commit",
      idempotencyKey: `wa:admitir:${params.idProveedor}`,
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
        ...(typeof params.marcaProveedorMs === "number" &&
        Number.isFinite(params.marcaProveedorMs) &&
        params.marcaProveedorMs > 0
          ? { marcaProveedorMs: params.marcaProveedorMs }
          : {}),
      },
    },
    params.http,
  );

  const cuerpo = (respuesta.datos ?? null) as Record<string, unknown> | null;
  if (!respuesta.ok || !cuerpo || cuerpo.ok !== true) {
    return {
      ok: false,
      duplicado: false,
      reclamable: false,
      permitidoPorCuota: false,
      debeEnviarAvisoLimite: false,
      presupuestoModeloDisponible: false,
      status: respuesta.status,
      error:
        respuesta.error?.mensaje ??
        "No se pudo admitir el mensaje en el kernel.",
    };
  }

  const datos = esRegistro(cuerpo.datos) ? cuerpo.datos : {};
  const estadoEntrega =
    typeof datos.estadoEntrega === "string"
      ? (datos.estadoEntrega as EstadoMensajeWhatsApp)
      : undefined;

  // Replay de idempotencia del kernel (`wa:admitir:<id>` ya comprometido):
  // siempre es duplicado y jamás vuelve a autorizar `debeEnviarAvisoLimite`.
  if (cuerpo.repetido === true) {
    return {
      ok: true,
      duplicado: true,
      reclamable: false,
      permitidoPorCuota: false,
      debeEnviarAvisoLimite: false,
      presupuestoModeloDisponible: false,
      estadoEntrega,
      status: respuesta.status,
    };
  }

  const presupuesto = estadoPresupuesto(params.destinatarioHash, datos);
  if (presupuesto) {
    if (
      presupuesto.persona.estado === "normal" &&
      presupuesto.espacio.estado === "normal"
    )
      console.info("agente.wa.presupuesto", presupuesto);
    else console.warn("agente.wa.presupuesto", presupuesto);
  }
  return {
    ok: true,
    duplicado: datos.duplicado === true,
    reclamable: datos.reclamable === true,
    permitidoPorCuota: datos.permitidoPorCuota === true,
    debeEnviarAvisoLimite: datos.debeEnviarAvisoLimite === true,
    presupuestoModeloDisponible: datos.presupuestoModeloDisponible === true,
    estadoEntrega,
    status: respuesta.status,
  };
}

/**
 * Reclama un mensaje admitido moviéndolo a `en_proceso` con arrendamiento
 * (`reclamado_por = tokenReclamo`) por CAS en SQL.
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

  const cuerpo = (respuesta.datos ?? null) as Record<string, unknown> | null;
  if (cuerpo && cuerpo.decision === "bloqueado") {
    return { ok: true, reclamado: false, status: respuesta.status };
  }

  if (!respuesta.ok || !cuerpo || cuerpo.ok !== true) {
    return {
      ok: false,
      reclamado: false,
      status: respuesta.status,
      error: respuesta.error?.mensaje ?? "No se pudo reclamar el mensaje.",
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
 * Llama a `POST /api/agente/envio` (`{ idProveedor, tokenReclamo, plan, usoModelo }`).
 * El servidor lee el rol desde la fila admitida, renderiza el cuerpo en proceso
 * con `responderAgente` y mueve `en_proceso → enviando` por CAS antes de
 * devolver el cuerpo. Si devuelve `409`, el agente NO envía nada.
 */
export async function prepararEnvioWhatsApp(params: {
  idProveedor: string;
  tokenReclamo: string;
  plan: Plan;
  usoModelo: boolean;
  http?: OpcionesHttp;
}): Promise<ResultadoPreparacionEnvioHttp> {
  const env = params.http?.env ?? process.env;
  const fetchFn = params.http?.fetchImpl ?? globalThis.fetch;
  const cab = construirCabeceras(env, true);
  if (!cab.ok) {
    return {
      ok: false,
      conflicto409: false,
      sinUrlPublica503: false,
      status: 0,
      error: cab.error.mensaje,
    };
  }

  const url = `${urlBaseControlVivo(env)}/api/agente/envio`;

  try {
    const resp = await fetchFn(url, {
      method: "POST",
      headers: cab.cabeceras,
      body: JSON.stringify({
        idProveedor: params.idProveedor,
        tokenReclamo: params.tokenReclamo,
        plan: params.plan,
        usoModelo: params.usoModelo,
      }),
      signal: AbortSignal.timeout(TIMEOUT_ENVIO_SERVIDOR_MS),
    });

    const json = (await resp.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;

    if (resp.status === 409) {
      return {
        ok: false,
        conflicto409: true,
        sinUrlPublica503: false,
        status: 409,
        error: "CAS perdido en /api/agente/envio.",
      };
    }

    if (resp.status === 503) {
      return {
        ok: false,
        conflicto409: false,
        sinUrlPublica503: true,
        status: 503,
        error: "Servidor sin URL pública configurada (503 SIN_URL_PUBLICA).",
      };
    }

    if (!resp.ok || !json || typeof json.cuerpo !== "string") {
      return {
        ok: false,
        conflicto409: false,
        sinUrlPublica503: false,
        status: resp.status,
        error: `Error en /api/agente/envio (HTTP ${resp.status}).`,
      };
    }

    return {
      ok: true,
      conflicto409: false,
      sinUrlPublica503: false,
      status: resp.status,
      datos: {
        cuerpo: json.cuerpo,
        intencionEfectiva: json.intencionEfectiva as IntencionMensajeWhatsApp,
        plantilla: String(json.plantilla ?? ""),
        version: String(json.version ?? ""),
        hashRespuesta: String(json.hashRespuesta ?? ""),
        longitudTexto: Number(json.longitudTexto ?? json.cuerpo.length),
        enlaces: Array.isArray(json.enlaces)
          ? (json.enlaces as EnlaceAgente[])
          : [],
      },
    };
  } catch {
    return {
      ok: false,
      conflicto409: false,
      sinUrlPublica503: false,
      status: 0,
      error: "Fallo de red llamando a /api/agente/envio.",
    };
  }
}

/**
 * Envía el borrador conversacional + resultados de herramientas del turno a
 * `POST /api/agente/envio-conversacional` para que el servidor ejecute la
 * guarda de salida de 5 reglas y el CAS `en_proceso → enviando` antes de Kapso.
 */
export async function prepararEnvioConversacionalWhatsApp(params: {
  idProveedor: string;
  tokenReclamo: string;
  texto: string;
  resultadosHerramientas: unknown[];
  usoModelo?: boolean;
  http?: OpcionesHttp;
}): Promise<ResultadoEnvioConversacionalHttp> {
  const env = params.http?.env ?? process.env;
  const fetchFn = params.http?.fetchImpl ?? globalThis.fetch;
  const cab = construirCabeceras(env, true);
  if (!cab.ok) {
    return {
      ok: false,
      guardaRechazada422: false,
      conflicto409: false,
      sinUrlPublica503: false,
      status: 0,
      error: cab.error.mensaje,
    };
  }

  const url = `${urlBaseControlVivo(env)}/api/agente/envio-conversacional`;

  try {
    const resp = await fetchFn(url, {
      method: "POST",
      headers: cab.cabeceras,
      body: JSON.stringify({
        idProveedor: params.idProveedor,
        tokenReclamo: params.tokenReclamo,
        texto: params.texto,
        resultadosHerramientas: params.resultadosHerramientas,
        usoModelo: params.usoModelo ?? true,
      }),
      signal: AbortSignal.timeout(TIMEOUT_ENVIO_SERVIDOR_MS),
    });

    const json = (await resp.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;

    if (
      resp.status === 422 &&
      esRegistro(json?.error) &&
      json.error.codigo === "GUARDA_RECHAZADA"
    ) {
      return {
        ok: false,
        guardaRechazada422: true,
        reintentoHasta:
          typeof json?.reintentoHasta === "number"
            ? json.reintentoHasta
            : undefined,
        conflicto409: false,
        sinUrlPublica503: false,
        status: 422,
        notaCorreccion:
          typeof json?.notaCorreccion === "string"
            ? json.notaCorreccion
            : "Corrige el borrador cumpliendo la guarda de salida.",
        violaciones: Array.isArray(json?.violaciones)
          ? (json.violaciones as Array<{ codigo: string; detalle: string }>)
          : [],
        error: "Guarda de salida rechazada (422).",
      };
    }

    if (resp.status === 409) {
      return {
        ok: false,
        guardaRechazada422: false,
        conflicto409: true,
        sinUrlPublica503: false,
        status: 409,
        error: "CAS perdido en /api/agente/envio-conversacional.",
      };
    }

    if (resp.status === 503) {
      return {
        ok: false,
        guardaRechazada422: false,
        conflicto409: false,
        sinUrlPublica503: true,
        status: 503,
        error: "Servidor sin URL pública configurada (503 SIN_URL_PUBLICA).",
      };
    }

    if (
      !resp.ok ||
      !json ||
      !Array.isArray(json.partes) ||
      typeof json.cuerpo !== "string"
    ) {
      return {
        ok: false,
        guardaRechazada422: false,
        conflicto409: false,
        sinUrlPublica503: false,
        status: resp.status,
        error: `Error en /api/agente/envio-conversacional (HTTP ${resp.status}).`,
      };
    }

    return {
      ok: true,
      guardaRechazada422: false,
      conflicto409: false,
      sinUrlPublica503: false,
      status: resp.status,
      datos: {
        partes: json.partes.map((p) => String(p)),
        cuerpo: json.cuerpo,
        intencionEfectiva: json.intencionEfectiva as IntencionMensajeWhatsApp,
        enlaces: Array.isArray(json.enlaces)
          ? (json.enlaces as EnlaceAgente[])
          : [],
        hashRespuesta: String(json.hashRespuesta ?? ""),
        longitudTexto: Number(json.longitudTexto ?? json.cuerpo.length),
      },
    };
  } catch {
    return {
      ok: false,
      guardaRechazada422: false,
      conflicto409: false,
      sinUrlPublica503: false,
      status: 0,
      error: "Fallo de red llamando a /api/agente/envio-conversacional.",
    };
  }
}

/**
 * Transiciona un mensaje a estado terminal (`respondido`, `entrega_incierta`,
 * `fallido` o `rechazado_limite`) por compare-and-set en el kernel.
 */
export async function cerrarMensajeWhatsApp(params: {
  rol: RolWhatsApp;
  destinatarioHash: string;
  idProveedor: string;
  estadoEntrega:
    | "respondido"
    | "entrega_incierta"
    | "fallido"
    | "rechazado_limite";
  intencion: IntencionMensajeWhatsApp;
  longitudTexto: number;
  hashRespuesta?: string;
  enlaces: EnlaceAgente[];
  idSalidaProveedor?: string;
  tokenReclamo?: string;
  http?: OpcionesHttp;
}): Promise<ResultadoCierreWhatsApp> {
  const respuesta = await invocarAccion(
    {
      actionId: "agente.mensaje",
      mode: "commit",
      idempotencyKey: `wa:cerrar:${params.idProveedor}:${params.estadoEntrega}:${params.tokenReclamo ?? "sin-token"}`,
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: params.rol,
        destinatarioHash: params.destinatarioHash,
        idProveedor: params.idProveedor,
        estadoEntrega: params.estadoEntrega,
        intencion: params.intencion,
        longitudTexto: params.longitudTexto,
        hashRespuesta: params.hashRespuesta,
        enlaces: params.enlaces.slice(0, 10),
        idSalidaProveedor: params.idSalidaProveedor,
        tokenReclamo: params.tokenReclamo,
      },
    },
    params.http,
  );

  const cuerpo = (respuesta.datos ?? null) as Record<string, unknown> | null;
  if (!respuesta.ok || !cuerpo || cuerpo.ok !== true) {
    return {
      ok: false,
      status: respuesta.status,
      error:
        respuesta.error?.mensaje ??
        "No se pudo cerrar la traza del mensaje en el kernel.",
    };
  }

  return { ok: true, status: respuesta.status };
}

export const WORKSPACE_DEMO_ID = "11111111-1111-4111-8111-111111111111";

const UUID_WORKSPACE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Comprueba si `CONTROL_VIVO_AGENTE_WORKSPACE` apunta a un espacio operativo
 * real (UUID válido distinto de `WORKSPACE_DEMO_ID`). Cuando falta o apunta a
 * `WORKSPACE_DEMO_ID`, `soloSecop()` en el servidor limita las lecturas a SECOP.
 */
export function espacioOperativoConfigurado(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const crudo = env.CONTROL_VIVO_AGENTE_WORKSPACE?.trim().toLowerCase();
  if (!crudo || !UUID_WORKSPACE.test(crudo) || crudo === WORKSPACE_DEMO_ID) {
    return null;
  }
  return crudo;
}

/**
 * Verifica al arranque del canal si hay funcionarios configurados en
 * `CONTROL_VIVO_WA_FUNCIONARIOS` contra un espacio ausente o `WORKSPACE_DEMO_ID`
 * y emite una advertencia explícita (sin secretos ni números telefónicos).
 */
export function verificarConfiguracionFuncionariosWhatsApp(
  env: Record<string, string | undefined> = process.env,
  avisar: (evento: string, detalle: Record<string, unknown>) => void = (
    evento,
    detalle,
  ) => console.warn(evento, detalle),
): {
  ok: boolean;
  funcionariosConfigurados: number;
  workspaceOperativo: string | null;
} {
  const entradas = (env.CONTROL_VIVO_WA_FUNCIONARIOS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const workspaceOperativo = espacioOperativoConfigurado(env);
  if (entradas.length > 0 && !workspaceOperativo) {
    avisar("agente.whatsapp.funcionarios_sin_espacio_operativo", {
      funcionariosConfigurados: entradas.length,
      motivo:
        "CONTROL_VIVO_AGENTE_WORKSPACE está vacío o apunta a WORKSPACE_DEMO; las sesiones de funcionario quedarán degradadas a alcance público hasta configurar un UUID de espacio operativo real.",
    });
    return {
      ok: false,
      funcionariosConfigurados: entradas.length,
      workspaceOperativo: null,
    };
  }
  return {
    ok: true,
    funcionariosConfigurados: entradas.length,
    workspaceOperativo,
  };
}

/**
 * Mensaje breve y fijo para el aviso único cuando una conversación supera
 * su límite de mensajes en la ventana de 10 minutos (trato de usted, sin enlaces).
 */
export function mensajeRechazoLimiteTasa(alcance: AlcanceWhatsApp): string {
  const limite =
    alcance === "funcionario"
      ? LIMITE_WA_FUNCIONARIO_POR_VENTANA
      : LIMITE_WA_PUBLICO_POR_VENTANA;
  return `Alcanzó el límite temporal de ${limite} mensajes en 10 minutos por WhatsApp. Espere unos minutos antes de escribir de nuevo.`;
}

/**
 * Envía una respuesta de texto por la API Meta-compatible de Kapso.
 * `env.KAPSO_PHONE_NUMBER_ID` tiene precedencia sobre el payload del webhook.
 * Distingue fallo determinista 4xx (`rechazado` → `fallido`) de 5xx/timeout/red
 * (`incierto` → `entrega_incierta`).
 */
export async function enviarTextoKapso(params: {
  destinoCrudo: string;
  texto: string;
  phoneNumberId?: string;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<ResultadoEnvioKapso> {
  const env = params.env ?? process.env;
  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  const apiKey = env.KAPSO_API_KEY?.trim();
  const phoneNumberId =
    env.KAPSO_PHONE_NUMBER_ID?.trim() || params.phoneNumberId?.trim();
  const base = (env.KAPSO_API_BASE_URL ?? "https://api.kapso.ai")
    .trim()
    .replace(/\/+$/, "");

  if (!apiKey || !phoneNumberId) {
    return {
      ok: false,
      estado: "rechazado",
      status: 0,
      idProveedor: null,
      error: "Faltan KAPSO_API_KEY o KAPSO_PHONE_NUMBER_ID.",
    };
  }

  const to = normalizarTelefonoDigitos(params.destinoCrudo);
  if (!to) {
    return {
      ok: false,
      estado: "rechazado",
      status: 0,
      idProveedor: null,
      error: "Número de destino vacío.",
    };
  }

  const url = `${base}/meta/whatsapp/v24.0/${encodeURIComponent(phoneNumberId)}/messages`;

  try {
    const resp = await fetchFn(url, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "text",
        text: {
          preview_url: false,
          body: params.texto,
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_KAPSO_MS),
    });

    const json = (await resp.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;

    if (!resp.ok) {
      const esDeterminista4xx = resp.status >= 400 && resp.status < 500;
      return {
        ok: false,
        estado: esDeterminista4xx ? "rechazado" : "incierto",
        status: resp.status,
        idProveedor: null,
        error: `Kapso respondió HTTP ${resp.status}.`,
      };
    }

    const mensajes = Array.isArray(json?.messages) ? json.messages : [];
    const primero = esRegistro(mensajes[0]) ? mensajes[0] : null;
    const idProveedor = typeof primero?.id === "string" ? primero.id : null;

    return {
      ok: true,
      estado: "enviado",
      status: resp.status,
      idProveedor,
    };
  } catch {
    return {
      ok: false,
      estado: "incierto",
      status: 0,
      idProveedor: null,
      error: "Error de red o tiempo agotado al enviar mensaje por Kapso.",
    };
  }
}
