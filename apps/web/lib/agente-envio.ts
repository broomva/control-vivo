import { createHash } from "node:crypto";
import {
  clavesDeRubros,
  conLectura,
  ejecutar,
  leerMensajeAgenteParaEnvio,
  leerPaginaPublicaEn,
  type MensajeAgenteAdmitido,
  type RolMensajeAgente,
} from "@control-vivo/kernel";
import {
  INTENCIONES_MENSAJE_AGENTE,
  type IntencionMensajeAgente,
} from "@control-vivo/ontology";
import { z } from "zod";
import type {
  ContextoAgente,
  EnlaceAgente,
  RespuestaAgente,
  RolWa,
} from "@/lib/agente";
import {
  evaluarGuardaSalida,
  extraerEvidenciaDeHerramientas,
  partirMensajeWhatsApp,
  type ViolacionGuarda,
} from "@/lib/agente/guarda-salida";
import { soloSecop } from "@/lib/agente-publico";
import { formatearCop } from "@/lib/formato";
import { describirResultados } from "./agente/diagnostico-guarda";
import {
  type JuzgarCifras,
  juezCifrasDelEntorno,
  type VeredictoJuezCifras,
} from "./agente/juez-cifras";
import { LITERALES } from "./agente/plantillas";

const ROLES_CONOCIDOS = new Set<RolMensajeAgente>([
  "publico",
  "coordinador",
  "ordenador",
  "aprobador",
  "receptor",
  "auditor",
]);

const INTENCIONES_CONOCIDAS = new Set<string>(INTENCIONES_MENSAJE_AGENTE);

export type FuncionResponderAgente = (
  ctx: ContextoAgente,
  entrada: {
    workspaceId: string;
    rol: RolWa;
    plan: unknown;
  },
) => Promise<RespuestaAgente>;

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
      datos: RespuestaAgente & {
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

const CLAVE_RUBRO_RE = /^[a-z0-9][a-z0-9-]*$/;
const CODIGO_DIVIPOLA_RE = /^\d{5}$/;

/**
 * Extrae únicamente claves cerradas del catálogo confirmadas por la respuesta
 * del servidor (`rubro` o `municipio`). Los términos de búsqueda libre
 * (`consulta` en `proveedor`) quedan transitorios y jamás se persisten en
 * `agente_mensajes.parametros` ni en `spine_events`.
 */
function extraerParametrosCatalogo(
  plan: unknown,
  respuesta: RespuestaAgente,
): Record<string, string> {
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
    return {};
  }
  const crudo = (plan as Record<string, unknown>).parametros;
  if (!crudo || typeof crudo !== "object" || Array.isArray(crudo)) {
    return {};
  }
  const mapa = crudo as Record<string, unknown>;

  if (
    respuesta.intencionEfectiva === "rubro" ||
    respuesta.intencionEfectiva === "rubro_estado"
  ) {
    const claveDesdeEnlace = respuesta.enlaces.find(
      (e) => e.kind === "vista_rubro" && e.key !== null,
    )?.key;
    if (claveDesdeEnlace && CLAVE_RUBRO_RE.test(claveDesdeEnlace)) {
      return { rubro: claveDesdeEnlace };
    }
    const rubroPlan = mapa.rubro;
    if (
      typeof rubroPlan === "string" &&
      rubroPlan.length <= 120 &&
      CLAVE_RUBRO_RE.test(rubroPlan)
    ) {
      return { rubro: rubroPlan };
    }
    return {};
  }

  if (respuesta.intencionEfectiva === "municipio") {
    const muniPlan = mapa.municipio;
    if (typeof muniPlan === "string" && CODIGO_DIVIPOLA_RE.test(muniPlan)) {
      return { municipio: muniPlan };
    }
    return {};
  }

  // `proveedor` (`consulta` libre) y todas las intenciones sin clave de catálogo: {}
  return {};
}

function rolParaAuditoriaKernel(rolGuardado: string): RolMensajeAgente {
  return ROLES_CONOCIDOS.has(rolGuardado as RolMensajeAgente)
    ? (rolGuardado as RolMensajeAgente)
    : "publico";
}

function intencionParaAuditoria(intencion: string): IntencionMensajeAgente {
  return INTENCIONES_CONOCIDAS.has(intencion)
    ? (intencion as IntencionMensajeAgente)
    : "ayuda";
}

/**
 * Núcleo de `POST /api/agente/envio`:
 * 1. Valida `{ idProveedor, tokenReclamo, plan, usoModelo }` (nunca acepta `rol`).
 * 2. Lee la fila admitida en PostgreSQL y exige `estado === "en_proceso"` con
 *    el mismo `tokenReclamo` (si no, `409`).
 * 3. Si falta URL pública (`urlBase === null`, devuelto por `urlBaseConfigurada`
 *    de L3), cierra la fila en `fallido` por CAS y responde `503 SIN_URL_PUBLICA`
 *    sin llamar a `responderAgente` ni al proveedor.
 * 4. Llama en proceso a `responderAgente({ urlBase }, { workspaceId, rol, plan })`
 *    pasando `fila.rol` tal como quedó persistido (sin mapear ni sustituir;
 *    `responderAgente` valida el rol en tiempo de ejecución y trata cualquier
 *    valor desconocido como público).
 * 5. Mueve `en_proceso → enviando` por CAS guardando `cuerpoRenderizado`,
 *    `hashRespuesta`, `longitudTexto` y todos los campos devueltos por
 *    `responderAgente` (`trazaRespuesta`, incluyendo `segmentos` y `hechos`, sin
 *    elegir un subconjunto). Si el CAS pierde, responde `409` y el agente no envía nada.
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
        "El servidor no tiene una URL pública configurada para los enlaces.",
    };
  }

  // El rol se entrega tal cual está persistido en `agente_mensajes`, sin mapear ni sustituir.
  const rolPersistido = fila.rol as RolWa;
  const borrador = await deps.responderAgente(
    { urlBase: params.urlBase },
    {
      workspaceId: params.workspaceId,
      rol: rolPersistido,
      plan,
    },
  );

  const evidencia = borrador.segmentos
    .flat()
    .flatMap((segmento): Record<string, string>[] => {
      if (!("hecho" in segmento)) return [];
      const valor = borrador.hechos[segmento.hecho];
      switch (segmento.tipo) {
        case "entero":
          return [{ cantidad: valor.replaceAll(".", "") }];
        case "cop":
          return [{ valorCop: valor.replace(/[$.\s]/g, "") }];
        case "porcentaje":
          return [{ porcentaje: valor.replace(/[%\s]/g, "") }];
        case "fecha":
          return [{ fecha: valor }];
        default:
          return [];
      }
    });
  const guarda = evaluarGuardaSalida({
    texto: borrador.cuerpo,
    resultadosHerramientas: evidencia,
    rol: rolPersistido,
    urlBase: params.urlBase,
    clavesRubroValidas: new Set(
      borrador.enlaces.flatMap((e) =>
        e.kind === "vista_rubro" && e.key ? [e.key] : [],
      ),
    ),
  });
  const respuesta: RespuestaAgente = guarda.ok
    ? borrador
    : {
        cuerpo: LITERALES.respaldo_seguro,
        intencionEfectiva: "ayuda",
        plantilla: "respaldo_seguro",
        version: "1",
        segmentos: [[{ literal: "respaldo_seguro" }]],
        hechos: [],
        enlaces: [],
      };

  const hashRespuesta = createHash("sha256")
    .update(respuesta.cuerpo, "utf8")
    .digest("hex");
  const longitudTexto = respuesta.cuerpo.length;
  const parametros = extraerParametrosCatalogo(plan, respuesta);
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
      intencion: intencionParaAuditoria(respuesta.intencionEfectiva),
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

export const esquemaSolicitudEnvioConversacional = z
  .object({
    idProveedor: z.string().trim().min(1).max(160),
    tokenReclamo: z.string().trim().min(8).max(120),
    texto: z.string().trim().min(1).max(4096),
    resultadosHerramientas: z.array(z.unknown()).max(40).default([]),
    usoModelo: z.boolean().optional().default(true),
  })
  .strict();

export type ResultadoEnvioConversacional =
  | {
      ok: true;
      status: 200;
      datos: {
        partes: string[];
        cuerpo: string;
        intencionEfectiva: IntencionMensajeAgente;
        enlaces: EnlaceAgente[];
        hashRespuesta: string;
        longitudTexto: number;
      };
    }
  | {
      ok: false;
      status: 422;
      codigo: "GUARDA_RECHAZADA";
      mensaje: string;
      violaciones: ViolacionGuarda[];
      notaCorreccion: string;
      reintentoHasta: number | null;
    }
  | {
      ok: false;
      status: 400 | 409 | 500 | 503;
      codigo: string;
      mensaje: string;
    };

/** Agrupa solo enteros COP con marcador monetario y respaldo en este turno. */
export function formatearMontosCop(
  texto: string,
  resultadosHerramientas: readonly unknown[],
): string {
  const { cop } = extraerEvidenciaDeHerramientas(
    resultadosHerramientas,
  ).numeros;
  const montos =
    /(\$ ?)\d{4,}(?![\p{L}\p{N}_]|[.,-]\d| \d)|(?<![\p{L}\p{N}_.,-])(?<!\d )\d{4,}(?= (?:COP|(?:de )?pesos)\b)/giu;
  return texto.replace(montos, (original, prefijo: string | undefined) => {
    const cifra = original.slice(prefijo?.length ?? 0);
    if (!cop.has(cifra)) return original;
    const agrupado = formatearCop(cifra);
    return prefijo ? agrupado : agrupado.slice("$ ".length);
  });
}

/**
 * Núcleo de `POST /api/agente/envio-conversacional`:
 * 1. Lee el rol desde la fila admitida en `agente_mensajes` (jamás desde la petición).
 * 2. Ejecuta en el servidor la guarda de salida de 5 reglas (`evaluarGuardaSalida`).
 *    Si falla, devuelve `422 GUARDA_RECHAZADA` con `notaCorreccion` dejando la
 *    fila en `en_proceso` para que el agente use el respaldo.
 * 3. Si aprueba, divide el texto al límite de WhatsApp (`partirMensajeWhatsApp`)
 *    y mueve `en_proceso → enviando` por CAS antes de llamar a Kapso.
 */
export async function prepararEnvioConversacionalAgente(
  deps: {
    leerMensaje?: (
      workspaceId: string,
      canal: "whatsapp",
      idProveedor: string,
    ) => Promise<MensajeAgenteAdmitido | null>;
    ejecutarAccion?: typeof ejecutar;
    leerClavesRubro?: (workspaceId: string) => Promise<Set<string>>;
    /** Compuerta de cifras; por defecto, Jev (TypeSafe) con la clave del servidor. */
    juzgarCifras?: JuzgarCifras;
  },
  params: {
    workspaceId: string;
    urlBase: string | null;
    solicitud: unknown;
  },
): Promise<ResultadoEnvioConversacional> {
  const leido = esquemaSolicitudEnvioConversacional.safeParse(params.solicitud);
  if (!leido.success) {
    return {
      ok: false,
      status: 400,
      codigo: "SOLICITUD_INVALIDA",
      mensaje: "Faltan idProveedor, tokenReclamo o texto válido.",
    };
  }

  const {
    idProveedor,
    tokenReclamo,
    texto: borrador,
    resultadosHerramientas,
    usoModelo,
  } = leido.data;
  const leerMensaje = deps.leerMensaje ?? leerMensajeAgenteParaEnvio;
  const ejecutarAccion = deps.ejecutarAccion ?? ejecutar;

  const fila = await leerMensaje(params.workspaceId, "whatsapp", idProveedor);
  if (
    !fila ||
    fila.estado !== "en_proceso" ||
    fila.reclamadoPor !== tokenReclamo ||
    !fila.vigenteHasta ||
    fila.vigenteHasta.getTime() <= Date.now()
  ) {
    return {
      ok: false,
      status: 409,
      codigo: "CAS_PERDIDO",
      mensaje:
        "El arrendamiento del mensaje cambió o no está en_proceso para este tokenReclamo.",
    };
  }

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
        "El servidor no tiene una URL pública configurada para los enlaces.",
    };
  }

  const clavesRubroValidas: Set<string> = deps.leerClavesRubro
    ? await deps.leerClavesRubro(params.workspaceId)
    : (await soloSecop(params.workspaceId))
      ? new Set<string>()
      : await conLectura(async (tx) => {
          const pagina = await leerPaginaPublicaEn(tx, params.workspaceId);
          if (!pagina) return new Set<string>();
          const claves = clavesDeRubros(
            pagina.tablero.rubros.map((r) => ({
              id: r.rubroId,
              nombre: r.nombre,
            })),
          );
          return new Set<string>(claves.values());
        });

  const texto = formatearMontosCop(borrador, resultadosHerramientas);
  const entradaGuarda = {
    texto,
    resultadosHerramientas,
    urlBase: params.urlBase,
    clavesRubroValidas,
    rol: fila.rol,
  };
  let guarda = evaluarGuardaSalida(entradaGuarda);

  // La regla de cifras es literal y detiene paráfrasis válidas. Si es la única
  // regla que falló, la compuerta Jev revisa cada cifra contra la evidencia.
  // Falla cerrado: sin veredicto afirmativo, o si la compuerta lanza, el
  // borrador sigue detenido.
  if (
    !guarda.ok &&
    guarda.violaciones.length > 0 &&
    guarda.violaciones.every((v) => v.codigo === "NUMERO_NO_RESPALDADO")
  ) {
    const juzgar = deps.juzgarCifras ?? juezCifrasDelEntorno();
    let veredicto: VeredictoJuezCifras;
    try {
      veredicto = await juzgar({ texto, resultadosHerramientas });
    } catch {
      // Lance síncrono o promesa rechazada: sin veredicto, sigue detenido.
      veredicto = {
        respaldado: false,
        cifrasRevisadas: 0,
        cifrasSinRespaldo: 0,
        motivo: "error",
      };
    }
    console.warn(
      JSON.stringify({
        codigo: "JUEZ_CIFRAS",
        respaldado: veredicto.respaldado,
        motivo: veredicto.motivo,
        cifrasRevisadas: veredicto.cifrasRevisadas,
        cifrasSinRespaldo: veredicto.cifrasSinRespaldo,
      }),
    );
    if (veredicto.respaldado) {
      guarda = evaluarGuardaSalida({
        ...entradaGuarda,
        cifrasAprobadasPorJuez: true,
      });
    }
  }

  if (!guarda.ok) {
    const herramientas = describirResultados(resultadosHerramientas);
    const formas = new Set<string>();
    for (const { codigo, diagnostico } of guarda.violaciones) {
      const contexto = diagnostico ?? { forma: "", antes: [], despues: [] };
      console.warn(JSON.stringify({ codigo, ...contexto, herramientas }));
      if (contexto.forma) formas.add(contexto.forma);
    }
    return {
      ok: false,
      status: 422,
      codigo: "GUARDA_RECHAZADA",
      reintentoHasta: fila.admiteCorreccion
        ? fila.vigenteHasta.getTime()
        : null,
      mensaje: "El borrador violó la guarda de salida del servidor.",
      violaciones: guarda.violaciones.map(({ codigo, detalle }) => ({
        codigo,
        detalle,
      })),
      notaCorreccion: [
        guarda.notaCorreccion ??
          "Use solo hechos de las herramientas de este turno.",
        "Formas detectadas: " + ([...formas].join(", ") || "sin cifra") + ".",
      ].join("\n"),
    };
  }

  const partes = partirMensajeWhatsApp(texto);
  const cuerpo = partes.join("\n\n");
  const hashRespuesta = createHash("sha256")
    .update(cuerpo, "utf8")
    .digest("hex");
  const longitudTexto = cuerpo.length;
  const rolAuditoria = rolParaAuditoriaKernel(fila.rol);
  const intencionEfectiva: IntencionMensajeAgente =
    rolAuditoria === "publico" ? "consulta_publica" : "consulta_mesa";

  const transicion = await ejecutarAccion({
    workspaceId: params.workspaceId,
    actionId: "agente.mensaje",
    mode: "commit",
    idempotencyKey: `wa:enviando:${idProveedor}:${tokenReclamo}`,
    usuario: { id: "agente", rol: "service_agent" },
    payload: {
      canal: "whatsapp",
      direccion: "saliente",
      rol: rolAuditoria,
      destinatarioHash: fila.destinatarioHash,
      idProveedor,
      estadoEntrega: "enviando",
      intencion: intencionEfectiva,
      longitudTexto,
      hashRespuesta,
      enlaces: guarda.enlacesValidados,
      tokenReclamo,
      plantilla: "conversacional",
      versionPlantilla: "1",
      parametros: {},
      trazaRespuesta: {
        modo: "conversacional",
        partes: partes.length,
        enlaces: guarda.enlacesValidados,
      },
      cuerpoRenderizado: cuerpo,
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
      partes,
      cuerpo,
      intencionEfectiva,
      enlaces: guarda.enlacesValidados,
      hashRespuesta,
      longitudTexto,
    },
  };
}
