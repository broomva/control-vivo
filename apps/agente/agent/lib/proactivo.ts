import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { consultarCaso } from "./casos";
import {
  invocarAccion,
  type OpcionesHttp,
  urlBaseControlVivo,
} from "./cliente";
import { traducirCodigoAlerta } from "./etiquetas-alertas";
import type { SnapshotAlerta } from "./simulacion";
import {
  ARRENDAMIENTO_WORKER_MS,
  cerrarMensajeWhatsApp,
  type EnlaceAgente,
  enviarTextoKapso,
  parsearListaFuncionarios,
  prepararEnvioConversacionalWhatsApp,
  type RolWhatsApp,
  VENTANA_SERVICIO_WA_MS,
} from "./whatsapp";

/** Umbral monetario por defecto para considerar material una alerta no bloqueante ($ 50.000.000 COP). */
export const UMBRAL_PROACTIVO_COP_DEFECTO = 50_000_000n;

/** Tope horario por defecto de avisos proactivos por funcionario. */
export const MAX_AVISOS_PROACTIVOS_POR_HORA_DEFECTO = 3;

const HORA_MS = 60 * 60 * 1000;
const RETENCION_DEDUPE_MS = 30 * 24 * HORA_MS;
const TOLERANCIA_FUTURO_VENTANA_MS = 5 * 60 * 1000;

const PATRON_DIGITOS = /^\d{1,18}$/;
const PATRON_CODIGO_RUBRO = /\b[A-Za-z]{2,5}[-_\s]\d{2,3}\b/g;
const PATRON_DOCUMENTO_O_TELEFONO =
  /\b(?:\d{3}[\s.]\d{3}[\s.]\d{3}[\s.-]\d|\d{8,10}-\d|(?:nit|c\.?\s*c\.?|c[eé]dula|documento|identificaci[oó]n)\s*(?:n[°º.]?|#|:)?\s*\d[\d.\-\s]{5,14}\d|(?:\+\s*57[\s.-]?|57[\s.-]?)?3\d{2}(?:[\s.-]?\d){7})\b/gi;
const PATRON_TOKEN_LARGO =
  /\b(?=[A-Za-z0-9_-]*[A-Za-z])(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{24,}\b|\b[A-Za-z0-9+/=_-]{28,}\b/g;
const PATRON_CONTRATO_ID = /^[A-Za-z0-9._-]{4,23}$/;

export interface AlertaRondaDatos extends SnapshotAlerta {
  actionId?: string | null;
  datos?: Record<string, unknown>;
  estado?: "abierta" | "resuelta";
}

export interface AsignacionPendienteRonda {
  id: string;
  concepto?: string;
  municipio?: string;
  montoCop?: string;
  pagadoCop?: string;
  estado?: string;
  creadoEn?: string;
}

export interface FacturaPendienteRonda {
  id: string;
  asignacionId?: string;
  asignacionConcepto?: string;
  numero?: string;
  montoCop?: string;
  estado?: string;
  creadoEn?: string;
}

export interface LecturaPendientesRonda {
  asignacionesAbiertas?: AsignacionPendienteRonda[];
  facturasPendientes?: FacturaPendienteRonda[];
  totales?: {
    asignacionesAbiertas?: number;
    facturasPendientes?: number;
  };
}

export interface VentanaFuncionarioAbierta {
  destinatarioHash: string;
  rol: RolWhatsApp;
  /** Número crudo en memoria local SOLO para entrega por Kapso; nunca se persiste ni se registra. */
  destinoCrudo: string;
  phoneNumberId?: string;
  ultimoEntranteMs: number;
}

export interface AlertaMaterial {
  alerta: AlertaRondaDatos;
  montoCop: bigint | null;
  referenciaContrato: string | null;
  motivoMaterial: "bloqueo" | "umbral_monto";
}

export interface MensajeProactivo {
  texto: string;
  resultadosHerramientas: Record<string, string>[];
  enlaces: EnlaceAgente[];
}

export interface ResultadoAvisosProactivos {
  activo: boolean;
  alertasMateriales: number;
  funcionariosAlcanzables: number;
  enviados: number;
  omitidosDedupe: number;
  omitidosLimiteHora: number;
  fallidos: number;
  bloqueadoPorEstado: boolean;
}

interface EstadoProactivoPersistido {
  /** Clave `${alertaId}:${destinatarioHash}` -> timestamp de envío en ms. */
  enviados: Record<string, number>;
  /** `destinatarioHash` -> lista de timestamps de envío en ms para ventana deslizante de 1 h. */
  enviosPorHora: Record<string, number[]>;
}

/**
 * Registro en memoria de ventanas abiertas de 24 horas de funcionarios en WhatsApp,
 * indexado por el hash del destinatario. Retiene `destinoCrudo` solo mientras la
 * ventana de 24 horas esté abierta y nunca se vuelca a disco, logs, memoria ni espina.
 */
const ventanasFuncionarios = new Map<string, VentanaFuncionarioAbierta>();

/**
 * Cerrojo en memoria: si falla la escritura del estado persistido tras un envío,
 * se detienen nuevos envíos proactivos en este proceso para no perder dedupe ni topes.
 */
let enviosDetenidosPorErrorEstado = false;

/** Limpia las ventanas en memoria (uso en pruebas). */
export function limpiarVentanasFuncionarios(): void {
  ventanasFuncionarios.clear();
}

/** Reinicia el cerrojo de error de persistencia (uso en pruebas). */
export function reiniciarCerrojoEstadoProactivo(): void {
  enviosDetenidosPorErrorEstado = false;
}

/** Indica si un funcionario (por hash) conserva ventana en memoria, sin exponer el teléfono. */
export function tieneVentanaFuncionarioEnMemoria(
  destinatarioHash: string,
): boolean {
  return ventanasFuncionarios.has(destinatarioHash.trim().toLowerCase());
}

/**
 * Elimina de memoria toda ventana cuyo último mensaje entrante supere las 24 horas
 * para no retener números crudos fuera de la ventana de atención de WhatsApp.
 */
export function purgarVentanasExpiradas(ahoraMs: number = Date.now()): number {
  let purgadas = 0;
  for (const [hash, ventana] of ventanasFuncionarios.entries()) {
    if (ahoraMs - ventana.ultimoEntranteMs > VENTANA_SERVICIO_WA_MS) {
      ventanasFuncionarios.delete(hash);
      purgadas += 1;
    }
  }
  return purgadas;
}

/**
 * Registra o renueva la ventana de servicio de 24 horas de un funcionario tras
 * un mensaje entrante verificado por el webhook de Kapso. Purga primero las
 * ventanas vencidas y jamás almacena una entrada ya expirada.
 */
export function registrarVentanaFuncionario(
  entrada: VentanaFuncionarioAbierta,
  ahoraMs: number = Date.now(),
): void {
  purgarVentanasExpiradas(ahoraMs);

  const hash = entrada.destinatarioHash.trim().toLowerCase();
  const destino = entrada.destinoCrudo.trim();
  if (
    !/^[0-9a-f]{64}$/.test(hash) ||
    !destino ||
    !Number.isFinite(entrada.ultimoEntranteMs) ||
    entrada.ultimoEntranteMs <= 0
  ) {
    return;
  }
  if (ahoraMs - entrada.ultimoEntranteMs > VENTANA_SERVICIO_WA_MS) {
    ventanasFuncionarios.delete(hash);
    return;
  }
  const previa = ventanasFuncionarios.get(hash);
  if (previa && previa.ultimoEntranteMs > entrada.ultimoEntranteMs) {
    return;
  }
  ventanasFuncionarios.set(hash, {
    destinatarioHash: hash,
    rol: entrada.rol,
    destinoCrudo: destino,
    phoneNumberId: entrada.phoneNumberId?.trim() || previa?.phoneNumberId,
    ultimoEntranteMs: entrada.ultimoEntranteMs,
  });
}

/**
 * Devuelve los funcionarios que cumplen ambas condiciones obligatorias:
 * 1. Siguen registrados en `CONTROL_VIVO_WA_FUNCIONARIOS`.
 * 2. Tienen una ventana de atención de WhatsApp abierta (último mensaje entrante <= 24 h).
 *
 * Purga automáticamente las ventanas vencidas para no retener teléfonos crudos en memoria.
 */
export function listarFuncionariosConVentanaAbierta(
  env: Record<string, string | undefined> = process.env,
  ahoraMs: number = Date.now(),
): VentanaFuncionarioAbierta[] {
  purgarVentanasExpiradas(ahoraMs);
  const registrados = parsearListaFuncionarios(
    env.CONTROL_VIVO_WA_FUNCIONARIOS,
  );
  const elegibles: VentanaFuncionarioAbierta[] = [];

  for (const [hash, ventana] of ventanasFuncionarios.entries()) {
    const edadMs = ahoraMs - ventana.ultimoEntranteMs;
    if (edadMs < -TOLERANCIA_FUTURO_VENTANA_MS) {
      continue;
    }
    const rolActual = registrados.get(hash);
    if (!rolActual) {
      continue;
    }
    elegibles.push({
      ...ventana,
      rol: rolActual,
    });
  }

  elegibles.sort((a, b) =>
    a.destinatarioHash.localeCompare(b.destinatarioHash),
  );
  return elegibles;
}

/** Feature flag: apagado por defecto, activo solo cuando es exactamente `"1"`. */
export function avisosProactivosActivos(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.CONTROL_VIVO_AVISOS_PROACTIVOS?.trim() === "1";
}

export function umbralProactivoCop(
  env: Record<string, string | undefined> = process.env,
): bigint {
  const crudo = env.CONTROL_VIVO_AVISO_UMBRAL_COP?.trim();
  if (crudo && PATRON_DIGITOS.test(crudo)) {
    return BigInt(crudo);
  }
  return UMBRAL_PROACTIVO_COP_DEFECTO;
}

export function limiteProactivoPorHora(
  env: Record<string, string | undefined> = process.env,
): number {
  const crudo = env.CONTROL_VIVO_AVISO_MAX_POR_HORA?.trim();
  if (crudo && /^\d+$/.test(crudo)) {
    return Math.min(Number(crudo), MAX_AVISOS_PROACTIVOS_POR_HORA_DEFECTO);
  }
  return MAX_AVISOS_PROACTIVOS_POR_HORA_DEFECTO;
}

export function resolverUrlBaseProactiva(
  env: Record<string, string | undefined> = process.env,
): string {
  const produccion = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const candidatas = [
    env.CONTROL_VIVO_URL_PUBLICA?.trim(),
    env.BETTER_AUTH_URL?.trim(),
    produccion ? `https://${produccion}` : undefined,
    urlBaseControlVivo(env),
  ];
  for (const candidata of candidatas) {
    if (!candidata) continue;
    try {
      const parsed = new URL(candidata);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.origin;
      }
    } catch {}
  }
  return urlBaseControlVivo(env);
}

/** Formatea pesos enteros sin pasar por Number: 85000000n -> "$ 85.000.000". */
export function formatearCopEntero(monto: bigint | string): string {
  const texto = typeof monto === "bigint" ? monto.toString() : monto.trim();
  if (!/^\d+$/.test(texto)) {
    return texto;
  }
  const limpio = texto.replace(/^0+(?=\d)/, "");
  const agrupado = limpio.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `$ ${agrupado}`;
}

function parsearMontoBigInt(valor: unknown): bigint | null {
  if (typeof valor === "bigint" && valor >= 0n) {
    return valor;
  }
  if (typeof valor === "number" && Number.isSafeInteger(valor) && valor >= 0) {
    return BigInt(valor);
  }
  if (typeof valor === "string") {
    const limpio = valor.trim();
    if (PATRON_DIGITOS.test(limpio)) {
      return BigInt(limpio);
    }
  }
  return null;
}

export function extraerMontoAlertaCop(
  alerta: AlertaRondaDatos,
  pendientes?: LecturaPendientesRonda | null,
): bigint | null {
  const datos = alerta.datos;
  if (datos) {
    const llavesMonto = [
      "montoCop",
      "montoFacturaCop",
      "valorCop",
      "montoSolicitadoCop",
      "sinRespaldoCop",
      "diferenciaCop",
      "saldoCop",
      "pagadoCop",
    ];
    for (const llave of llavesMonto) {
      const monto = parsearMontoBigInt(datos[llave]);
      if (monto !== null) {
        return monto;
      }
    }

    if (pendientes) {
      const facturaId =
        typeof datos.facturaId === "string" ? datos.facturaId : null;
      if (facturaId && pendientes.facturasPendientes) {
        const fac = pendientes.facturasPendientes.find(
          (f) => f.id === facturaId,
        );
        const monto = parsearMontoBigInt(fac?.montoCop);
        if (monto !== null) return monto;
      }
      const asignacionId =
        typeof datos.asignacionId === "string" ? datos.asignacionId : null;
      if (asignacionId && pendientes.asignacionesAbiertas) {
        const asig = pendientes.asignacionesAbiertas.find(
          (a) => a.id === asignacionId,
        );
        const monto = parsearMontoBigInt(asig?.montoCop);
        if (monto !== null) return monto;
      }
    }
  }
  return null;
}

function esCodigoRubro(texto: string): boolean {
  PATRON_CODIGO_RUBRO.lastIndex = 0;
  return PATRON_CODIGO_RUBRO.test(texto);
}

function esIdContratoValido(texto: string): boolean {
  if (!PATRON_CONTRATO_ID.test(texto)) return false;
  if (!/[A-Za-z]/.test(texto) || !/\d/.test(texto)) return false;
  if (esCodigoRubro(texto)) return false;
  return true;
}

export function sanearTextoSinSensibles(texto: string): string {
  return texto
    .replaceAll("—", ", ")
    .replaceAll("–", ", ")
    .replace(PATRON_DOCUMENTO_O_TELEFONO, "")
    .replace(PATRON_CODIGO_RUBRO, "")
    .replace(PATRON_TOKEN_LARGO, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function extraerReferenciaContratoSegura(
  alerta: AlertaRondaDatos,
  pendientes?: LecturaPendientesRonda | null,
): string | null {
  const datos = alerta.datos;
  const candidatasId = [
    datos?.referenciaContrato,
    datos?.numeroContrato,
    datos?.contrato,
    datos?.contratoId,
    datos?.secopId,
    datos?.procesoId,
    datos?.facturaNumero,
    datos?.numero,
  ];
  for (const candidata of candidatasId) {
    if (typeof candidata !== "string") continue;
    const limpia = candidata.trim();
    if (esIdContratoValido(limpia)) {
      return limpia;
    }
  }

  const asignacionId =
    typeof datos?.asignacionId === "string" ? datos.asignacionId.trim() : null;
  if (asignacionId && esIdContratoValido(asignacionId)) {
    return asignacionId;
  }

  // Como respaldo, concepto legible sin números ni códigos sensibles.
  const conceptoDirecto =
    typeof datos?.concepto === "string" ? datos.concepto : null;
  const conceptoPendiente =
    asignacionId && pendientes?.asignacionesAbiertas
      ? (pendientes.asignacionesAbiertas.find((a) => a.id === asignacionId)
          ?.concepto ?? null)
      : null;
  const conceptoCrudo = conceptoDirecto ?? conceptoPendiente;
  if (conceptoCrudo) {
    const limpio = sanearTextoSinSensibles(conceptoCrudo)
      .replace(/\d+/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60);
    if (limpio.length >= 4) {
      return limpio;
    }
  }

  return null;
}

/**
 * Selecciona alertas materiales de la ronda:
 * - Severidad más alta (`bloqueo`), o
 * - Monto en juego >= `CONTROL_VIVO_AVISO_UMBRAL_COP` (por defecto $ 50.000.000 COP).
 *
 * Ordena priorizando `bloqueo`, luego mayor monto y más reciente.
 */
export function seleccionarAlertasMateriales(
  alertasNuevas: readonly AlertaRondaDatos[],
  env: Record<string, string | undefined> = process.env,
  pendientes?: LecturaPendientesRonda | null,
): AlertaMaterial[] {
  const umbral = umbralProactivoCop(env);
  const materiales: AlertaMaterial[] = [];

  for (const alerta of alertasNuevas) {
    if (alerta.codigo === "AGENTE_NOTA" || alerta.codigo === "AGENTE_MENSAJE") {
      continue;
    }
    const montoCop = extraerMontoAlertaCop(alerta, pendientes);
    const esBloqueo = alerta.nivel === "bloqueo";
    const superaUmbral = montoCop !== null && montoCop >= umbral;
    if (!esBloqueo && !superaUmbral) {
      continue;
    }
    materiales.push({
      alerta,
      montoCop,
      referenciaContrato: extraerReferenciaContratoSegura(alerta, pendientes),
      motivoMaterial: esBloqueo ? "bloqueo" : "umbral_monto",
    });
  }

  materiales.sort((a, b) => {
    if (a.motivoMaterial !== b.motivoMaterial) {
      return a.motivoMaterial === "bloqueo" ? -1 : 1;
    }
    const ma = a.montoCop ?? -1n;
    const mb = b.montoCop ?? -1n;
    if (ma !== mb) {
      return mb > ma ? 1 : -1;
    }
    const ta = Date.parse(a.alerta.creadoEn) || 0;
    const tb = Date.parse(b.alerta.creadoEn) || 0;
    if (ta !== tb) {
      return tb - ta;
    }
    return a.alerta.id.localeCompare(b.alerta.id);
  });

  return materiales;
}

function explicarImpactoAlerta(alerta: AlertaRondaDatos): string {
  switch (alerta.codigo) {
    case "CUPO_EXCEDIDO":
    case "RUBRO_CONGELADO":
    case "RUBRO_SOBRE_TOPE":
    case "ASIGNADO_SUPERA_TOPE":
    case "PAGO_SUPERA_ASIGNADO":
    case "PAGO_SUPERA_CONTRATADO":
      return "el monto supera el cupo o saldo disponible registrado y requiere revisión.";
    case "FACTURA_DUPLICADA":
      return "hay una coincidencia con un registro previo de facturación que requiere verificación.";
    case "SOBRECOSTO":
    case "SOBREPRECIO":
    case "PRECIO_SOBRE_REFERENCIA":
      return "el valor unitario supera la referencia registrada y justifica pedir los soportes del precio.";
    case "PROVEEDOR_LISTA_RESTRICTIVA":
    case "PROVEEDOR_CON_ANTECEDENTES":
    case "PROVEEDOR_ACTIVIDAD_AJENA":
    case "PROVEEDOR_NO_HABILITADO":
      return "el proveedor presenta una señal de verificación que requiere cotejar los soportes del expediente.";
    default:
      return "la señal requiere revisar los soportes y, si corresponde, elevarla a la autoridad competente.";
  }
}

/**
 * Construye el borrador proactivo para WhatsApp en español claro, sin em-dash,
 * sin documentos personales ni códigos internos de rubro, respaldando cada cifra
 * e identificador en `resultadosHerramientas` para pasar la guarda de salida.
 */
export function construirMensajeProactivo(params: {
  alerta: AlertaRondaDatos;
  montoCop: bigint | null;
  referenciaContrato: string | null;
  urlBase: string;
  avisoCaso?: string;
}): MensajeProactivo {
  const nivelTexto =
    params.alerta.nivel === "bloqueo"
      ? "prioridad alta"
      : params.alerta.nivel === "revision"
        ? "revisión"
        : "aviso";
  const etiqueta = sanearTextoSinSensibles(
    traducirCodigoAlerta(params.alerta.codigo),
  );
  const resultadosHerramientas: Record<string, string>[] = [];

  let tramoMonto = "";
  if (params.montoCop !== null && params.montoCop > 0n) {
    tramoMonto = ` por ${formatearCopEntero(params.montoCop)}`;
    resultadosHerramientas.push({ montoCop: params.montoCop.toString() });
  }

  let tramoContrato = "";
  if (params.referenciaContrato) {
    const refLimpia = params.referenciaContrato.trim();
    if (esIdContratoValido(refLimpia)) {
      tramoContrato = ` en el contrato ${refLimpia}`;
      resultadosHerramientas.push({ contrato: refLimpia });
    } else {
      const conceptoSeguro = sanearTextoSinSensibles(refLimpia)
        .replace(/\d+/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (conceptoSeguro.length >= 4) {
        tramoContrato = ` en ${conceptoSeguro}`;
      }
    }
  }

  const baseLimpia = params.urlBase.replace(/\/+$/u, "");
  const enlaceUrl = `${baseLimpia}/mesa/alertas`;
  const impacto = explicarImpactoAlerta(params.alerta);

  const texto = [
    `Aviso de Control Vivo: nueva alerta de ${nivelTexto}. ${etiqueta}${tramoMonto}${tramoContrato}.`,
    `Por qué importa: ${impacto}`,
    `Ver en la Mesa: ${enlaceUrl}`,
    "En entidades públicas, la autoridad competente decide cómo actuar.",
    ...(params.avisoCaso ? [params.avisoCaso] : []),
  ].join("\n");

  return {
    texto,
    resultadosHerramientas,
    enlaces: [{ kind: "mesa_alertas", key: null }],
  };
}

function rutaArchivoEstado(env: Record<string, string | undefined>): string {
  const configurada = env.CONTROL_VIVO_PROACTIVO_ESTADO_ARCHIVO?.trim();
  if (configurada) {
    return configurada;
  }
  return join(tmpdir(), "control-vivo-proactivo-estado.json");
}

function esObjetoPlano(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === "object" && !Array.isArray(valor);
}

type ResultadoLecturaEstado =
  | { ok: true; estado: EstadoProactivoPersistido }
  | { ok: false; motivo: string };

function leerEstadoPersistido(
  ruta: string,
  ahoraMs: number,
): ResultadoLecturaEstado {
  let crudo: string;
  try {
    crudo = readFileSync(ruta, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException | null)?.code === "ENOENT") {
      return { ok: true, estado: { enviados: {}, enviosPorHora: {} } };
    }
    console.warn("agente.proactivo.estado_ilegible", {
      motivo: err instanceof Error ? err.message : "error_lectura",
    });
    return { ok: false, motivo: "error_lectura" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(crudo);
  } catch (err) {
    console.warn("agente.proactivo.estado_corrupto", {
      motivo: err instanceof Error ? err.message : "json_invalido",
    });
    return { ok: false, motivo: "json_invalido" };
  }

  if (
    !esObjetoPlano(parsed) ||
    !esObjetoPlano(parsed.enviados) ||
    !esObjetoPlano(parsed.enviosPorHora)
  ) {
    console.warn("agente.proactivo.estado_corrupto", {
      motivo: "esquema_invalido",
    });
    return { ok: false, motivo: "esquema_invalido" };
  }

  const enviados: Record<string, number> = {};
  for (const [k, v] of Object.entries(parsed.enviados)) {
    if (typeof v !== "number" || !Number.isFinite(v)) {
      console.warn("agente.proactivo.estado_corrupto", {
        motivo: "enviados_invalido",
      });
      return { ok: false, motivo: "enviados_invalido" };
    }
    if (ahoraMs - v <= RETENCION_DEDUPE_MS) {
      enviados[k] = v;
    }
  }

  const enviosPorHora: Record<string, number[]> = {};
  for (const [hash, lista] of Object.entries(parsed.enviosPorHora)) {
    if (!Array.isArray(lista)) {
      console.warn("agente.proactivo.estado_corrupto", {
        motivo: "envios_por_hora_invalido",
      });
      return { ok: false, motivo: "envios_por_hora_invalido" };
    }
    const vigentes: number[] = [];
    for (const ts of lista) {
      if (typeof ts !== "number" || !Number.isFinite(ts)) {
        console.warn("agente.proactivo.estado_corrupto", {
          motivo: "marca_tiempo_invalida",
        });
        return { ok: false, motivo: "marca_tiempo_invalida" };
      }
      if (ahoraMs - ts < HORA_MS && ts <= ahoraMs) {
        vigentes.push(ts);
      }
    }
    if (vigentes.length > 0) {
      enviosPorHora[hash] = vigentes;
    }
  }

  return { ok: true, estado: { enviados, enviosPorHora } };
}

function guardarEstadoPersistido(
  ruta: string,
  estado: EstadoProactivoPersistido,
): boolean {
  let temporal: string | null = null;
  try {
    mkdirSync(dirname(ruta), { recursive: true });
    temporal = `${ruta}.${process.pid}.${Date.now()}.${randomUUID().slice(0, 8)}.tmp`;
    writeFileSync(temporal, JSON.stringify(estado), "utf8");
    renameSync(temporal, ruta);
    return true;
  } catch (err) {
    if (temporal) {
      try {
        rmSync(temporal, { force: true });
      } catch {}
    }
    enviosDetenidosPorErrorEstado = true;
    console.warn("agente.proactivo.estado_no_persistido", {
      motivo: err instanceof Error ? err.message : "error_escritura",
    });
    return false;
  }
}

export function claveDedupeProactiva(
  alertaId: string,
  destinatarioHash: string,
): string {
  return `${alertaId}:${destinatarioHash.toLowerCase()}`;
}

export function construirIdProveedorProactivo(
  alertaId: string,
  destinatarioHash: string,
): string {
  return `proactivo:${alertaId.slice(0, 80)}:${destinatarioHash.toLowerCase().slice(0, 16)}`;
}

async function admitirSalienteProactivo(params: {
  rol: RolWhatsApp;
  destinatarioHash: string;
  idProveedor: string;
  longitudTexto: number;
  marcaProveedorMs: number;
  http?: OpcionesHttp;
}): Promise<{
  ok: boolean;
  duplicado: boolean;
  reclamable: boolean;
  permitidoPorCuota: boolean;
}> {
  const respuesta = await invocarAccion(
    {
      actionId: "agente.mensaje",
      mode: "commit",
      idempotencyKey: `wa:admitir:${params.idProveedor}`,
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: params.rol,
        destinatarioHash: params.destinatarioHash,
        idProveedor: params.idProveedor,
        estadoEntrega: "recibido",
        intencion: "alertas",
        longitudTexto: params.longitudTexto,
        enlaces: [],
        marcaProveedorMs: params.marcaProveedorMs,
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
    };
  }
  if (cuerpo.repetido === true) {
    return {
      ok: true,
      duplicado: true,
      reclamable: false,
      permitidoPorCuota: false,
    };
  }
  const datos =
    cuerpo.datos && typeof cuerpo.datos === "object"
      ? (cuerpo.datos as Record<string, unknown>)
      : {};
  return {
    ok: true,
    duplicado: datos.duplicado === true,
    reclamable: datos.reclamable === true,
    permitidoPorCuota: datos.permitidoPorCuota === true,
  };
}

async function reclamarSalienteProactivo(params: {
  rol: RolWhatsApp;
  destinatarioHash: string;
  idProveedor: string;
  longitudTexto: number;
  tokenReclamo: string;
  http?: OpcionesHttp;
}): Promise<boolean> {
  const respuesta = await invocarAccion(
    {
      actionId: "agente.mensaje",
      mode: "commit",
      idempotencyKey: `wa:reclamar:${params.idProveedor}:${params.tokenReclamo}`,
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: params.rol,
        destinatarioHash: params.destinatarioHash,
        idProveedor: params.idProveedor,
        estadoEntrega: "en_proceso",
        intencion: "alertas",
        longitudTexto: params.longitudTexto,
        enlaces: [],
        tokenReclamo: params.tokenReclamo,
        arrendamientoMs: ARRENDAMIENTO_WORKER_MS,
      },
    },
    params.http,
  );
  const cuerpo = (respuesta.datos ?? null) as Record<string, unknown> | null;
  if (
    !respuesta.ok ||
    !cuerpo ||
    cuerpo.ok !== true ||
    cuerpo.decision === "bloqueado"
  ) {
    return false;
  }
  const datos =
    cuerpo.datos && typeof cuerpo.datos === "object"
      ? (cuerpo.datos as Record<string, unknown>)
      : {};
  return datos.reclamado === true;
}

async function enviarUnoProactivo(params: {
  funcionario: VentanaFuncionarioAbierta;
  item: AlertaMaterial;
  urlBase: string;
  http?: OpcionesHttp;
}): Promise<"enviado" | "duplicado" | "fallido"> {
  const { funcionario, item, urlBase, http } = params;
  const idProveedor = construirIdProveedorProactivo(
    item.alerta.id,
    funcionario.destinatarioHash,
  );
  const caso = await consultarCaso({ alerta: item.alerta.id }, http);
  const avisoCaso = caso.ok && caso.datos?.texto ? caso.datos.aviso : undefined;
  const mensaje = construirMensajeProactivo({
    alerta: item.alerta,
    montoCop: item.montoCop,
    referenciaContrato: item.referenciaContrato,
    urlBase,
    avisoCaso,
  });

  // 1. Registrar en el mismo log saliente durable (`agente_mensajes`)
  const admision = await admitirSalienteProactivo({
    rol: funcionario.rol,
    destinatarioHash: funcionario.destinatarioHash,
    idProveedor,
    longitudTexto: mensaje.texto.length,
    marcaProveedorMs: funcionario.ultimoEntranteMs,
    http,
  });
  if (!admision.ok) {
    return "fallido";
  }
  if (admision.duplicado) {
    return "duplicado";
  }
  if (!admision.reclamable || !admision.permitidoPorCuota) {
    return "fallido";
  }

  // 2. Reclamar con arrendamiento
  const tokenReclamo = randomUUID();
  const reclamado = await reclamarSalienteProactivo({
    rol: funcionario.rol,
    destinatarioHash: funcionario.destinatarioHash,
    idProveedor,
    longitudTexto: mensaje.texto.length,
    tokenReclamo,
    http,
  });
  if (!reclamado) {
    return "fallido";
  }

  // 3. Pasar la guarda de salida del servidor y transicionar a `enviando`
  const prep = await prepararEnvioConversacionalWhatsApp({
    idProveedor,
    tokenReclamo,
    texto: mensaje.texto,
    resultadosHerramientas: mensaje.resultadosHerramientas,
    usoModelo: false,
    http,
  });
  if (!prep.ok || !prep.datos) {
    if (!prep.conflicto409) {
      await cerrarMensajeWhatsApp({
        rol: funcionario.rol,
        destinatarioHash: funcionario.destinatarioHash,
        idProveedor,
        estadoEntrega: "fallido",
        intencion: "error_entrega",
        longitudTexto: 0,
        enlaces: [],
        tokenReclamo,
        http,
      });
    }
    return "fallido";
  }

  // 4. Enviar por Kapso
  let estadoFinal: "respondido" | "fallido" | "entrega_incierta" = "respondido";
  let ultimoIdSalida: string | undefined;
  for (let i = 0; i < prep.datos.partes.length; i += 1) {
    const envio = await enviarTextoKapso({
      destinoCrudo: funcionario.destinoCrudo,
      texto: prep.datos.partes[i],
      phoneNumberId: funcionario.phoneNumberId,
      env: http?.env,
      fetchImpl: http?.fetchImpl,
    });
    if (envio.ok) {
      ultimoIdSalida = envio.idProveedor ?? ultimoIdSalida;
      continue;
    }
    if (envio.estado === "rechazado" && i === 0) {
      estadoFinal = "fallido";
    } else {
      estadoFinal = "entrega_incierta";
    }
    break;
  }

  // 5. Cerrar estado terminal en `agente_mensajes`
  await cerrarMensajeWhatsApp({
    rol: funcionario.rol,
    destinatarioHash: funcionario.destinatarioHash,
    idProveedor,
    estadoEntrega: estadoFinal,
    intencion: prep.datos.intencionEfectiva,
    longitudTexto: prep.datos.longitudTexto,
    hashRespuesta: prep.datos.hashRespuesta,
    enlaces: prep.datos.enlaces,
    idSalidaProveedor: ultimoIdSalida,
    tokenReclamo,
    http,
  });

  return estadoFinal === "fallido" ? "fallido" : "enviado";
}

/**
 * Ejecuta el despacho de avisos proactivos por WhatsApp tras una ronda con
 * cambios materiales. Respeta el feature flag, ventana de 24 h, dedupe
 * persistido por `(alertaId, funcionario)`, tope de 1 aviso por funcionario por
 * ronda y tope por hora configurable por entorno.
 */
export async function ejecutarAvisosProactivos(params: {
  alertasNuevas: readonly AlertaRondaDatos[];
  pendientes?: LecturaPendientesRonda | null;
  env?: Record<string, string | undefined>;
  http?: OpcionesHttp;
  ahoraMs?: number;
}): Promise<ResultadoAvisosProactivos> {
  const env = params.env ?? params.http?.env ?? process.env;
  const ahoraMs = params.ahoraMs ?? Date.now();
  purgarVentanasExpiradas(ahoraMs);

  if (!avisosProactivosActivos(env)) {
    return {
      activo: false,
      alertasMateriales: 0,
      funcionariosAlcanzables: 0,
      enviados: 0,
      omitidosDedupe: 0,
      omitidosLimiteHora: 0,
      fallidos: 0,
      bloqueadoPorEstado: false,
    };
  }

  const materiales = seleccionarAlertasMateriales(
    params.alertasNuevas,
    env,
    params.pendientes,
  );
  if (materiales.length === 0) {
    return {
      activo: true,
      alertasMateriales: 0,
      funcionariosAlcanzables: 0,
      enviados: 0,
      omitidosDedupe: 0,
      omitidosLimiteHora: 0,
      fallidos: 0,
      bloqueadoPorEstado: false,
    };
  }

  const funcionarios = listarFuncionariosConVentanaAbierta(env, ahoraMs);
  if (funcionarios.length === 0) {
    return {
      activo: true,
      alertasMateriales: materiales.length,
      funcionariosAlcanzables: 0,
      enviados: 0,
      omitidosDedupe: 0,
      omitidosLimiteHora: 0,
      fallidos: 0,
      bloqueadoPorEstado: false,
    };
  }

  if (enviosDetenidosPorErrorEstado) {
    return {
      activo: true,
      alertasMateriales: materiales.length,
      funcionariosAlcanzables: funcionarios.length,
      enviados: 0,
      omitidosDedupe: 0,
      omitidosLimiteHora: 0,
      fallidos: 0,
      bloqueadoPorEstado: true,
    };
  }

  const maxPorHora = limiteProactivoPorHora(env);
  const rutaEstado = rutaArchivoEstado(env);
  const lecturaEstado = leerEstadoPersistido(rutaEstado, ahoraMs);
  if (!lecturaEstado.ok) {
    return {
      activo: true,
      alertasMateriales: materiales.length,
      funcionariosAlcanzables: funcionarios.length,
      enviados: 0,
      omitidosDedupe: 0,
      omitidosLimiteHora: 0,
      fallidos: 0,
      bloqueadoPorEstado: true,
    };
  }

  const estado = lecturaEstado.estado;
  const urlBase = resolverUrlBaseProactiva(env);
  const http: OpcionesHttp = params.http ?? { env };

  let enviados = 0;
  let omitidosDedupe = 0;
  let omitidosLimiteHora = 0;
  let fallidos = 0;
  let bloqueadoPorEstado = false;

  for (const funcionario of funcionarios) {
    const historialHora = (
      estado.enviosPorHora[funcionario.destinatarioHash] ?? []
    ).filter((ts) => ahoraMs - ts < HORA_MS && ts <= ahoraMs);

    const candidata = materiales.find(
      (item) =>
        !(
          claveDedupeProactiva(item.alerta.id, funcionario.destinatarioHash) in
          estado.enviados
        ),
    );
    if (!candidata) {
      omitidosDedupe += 1;
      continue;
    }

    if (maxPorHora <= 0 || historialHora.length >= maxPorHora) {
      omitidosLimiteHora += 1;
      continue;
    }

    // Máximo un aviso proactivo por funcionario por ronda.
    const resultado = await enviarUnoProactivo({
      funcionario,
      item: candidata,
      urlBase,
      http,
    });

    const clave = claveDedupeProactiva(
      candidata.alerta.id,
      funcionario.destinatarioHash,
    );
    if (resultado === "enviado") {
      enviados += 1;
      estado.enviados[clave] = ahoraMs;
      estado.enviosPorHora[funcionario.destinatarioHash] = [
        ...historialHora,
        ahoraMs,
      ];
      if (!guardarEstadoPersistido(rutaEstado, estado)) {
        bloqueadoPorEstado = true;
        break;
      }
    } else if (resultado === "duplicado") {
      omitidosDedupe += 1;
      estado.enviados[clave] = ahoraMs;
      if (!guardarEstadoPersistido(rutaEstado, estado)) {
        bloqueadoPorEstado = true;
        break;
      }
    } else {
      fallidos += 1;
    }
  }

  return {
    activo: true,
    alertasMateriales: materiales.length,
    funcionariosAlcanzables: funcionarios.length,
    enviados,
    omitidosDedupe,
    omitidosLimiteHora,
    fallidos,
    bloqueadoPorEstado,
  };
}
