import { z } from "zod";
import { definirAccion } from "./contrato";

/** Código estable de la alerta tipo aviso generada por agente.nota. */
export const CODIGO_ALERTA_NOTA_AGENTE = "AGENTE_NOTA";

/**
 * Cadencia de la ronda de control programada del agente. La programación
 * (`apps/agente/agent/schedules/ronda-control.ts`) y la Mesa leen esta misma
 * constante para no contar dos cadencias distintas.
 */
export const RONDA_AGENTE_MINUTOS = 10;
export const CRON_RONDA_AGENTE = `*/${RONDA_AGENTE_MINUTOS} * * * *`;

/** Código estable de la alerta tipo aviso generada por agente.mensaje. */
export const CODIGO_ALERTA_MENSAJE_AGENTE = "AGENTE_MENSAJE";

/** Estados del ciclo de vida durable de un mensaje de canal externo. */
export const ESTADOS_MENSAJE_AGENTE = [
  "recibido",
  "en_proceso",
  "enviando",
  "respondido",
  "entrega_incierta",
  "rechazado_limite",
  "fallido",
] as const;

export type EstadoMensajeAgente = (typeof ESTADOS_MENSAJE_AGENTE)[number];

/**
 * Etiquetas cerradas de intención / resultado (nunca texto libre):
 * las 11 intenciones del catálogo de WhatsApp (`apps/web/lib/agente`, PR #54)
 * más las etiquetas operativas de admisión, cuota, expiración y entrega.
 */
export const INTENCIONES_MENSAJE_AGENTE = [
  "ayuda",
  "resumen",
  "rubro",
  "contratos_sismo",
  "municipio",
  "proveedor",
  "metrica",
  "fuera_de_alcance",
  "mis_pendientes",
  "alertas",
  "rubro_estado",
  "consulta_publica",
  "consulta_mesa",
  "limite_tasa",
  "mensaje_antiguo",
  "arrendamiento_expirado",
  "presupuesto_agotado",
  "sin_respuesta",
  "error_entrega",
] as const;

export type IntencionMensajeAgente =
  (typeof INTENCIONES_MENSAJE_AGENTE)[number];

/**
 * Tipos cerrados de enlace de Control Vivo — alineados 1:1 con
 * `apps/web/lib/agente/enlaces.ts` (PR #54). `key` es null para todos salvo
 * `vista_rubro`, donde lleva la clave pública del rubro construida por el servidor.
 */
export const TIPOS_ENLACE_AGENTE = [
  "vista",
  "vista_rubro",
  "atlas",
  "atlas_territorio",
  "mesa",
  "mesa_acciones",
  "mesa_alertas",
] as const;

export type TipoEnlaceAgente = (typeof TIPOS_ENLACE_AGENTE)[number];

/** Largo máximo persistido de un cuerpo de WhatsApp (límite de texto de WhatsApp). */
export const LARGO_MAXIMO_MENSAJE_AGENTE = 4096;

const HASH_SHA256_HEX = /^[0-9a-f]{64}$/i;

const parEnlaceSchema = z
  .object({
    kind: z.enum(TIPOS_ENLACE_AGENTE),
    key: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .regex(/^[a-z0-9][a-z0-9-]*$/, "Clave de enlace inválida.")
      .nullable(),
  })
  .strict()
  .refine((v) => (v.kind === "vista_rubro" ? v.key !== null : v.key === null), {
    message: "Solo `vista_rubro` lleva `key`; los demás enlaces llevan null.",
  });

/**
 * Nota operativa registrada por el agente siempre activo en la espina y en
 * alertas de revisión (nivel `aviso`) sin tocar montos ni dinero.
 */
export const agenteNota = definirAccion({
  id: "agente.nota",
  titulo: "Registrar nota del agente",
  descripcion:
    "Registra una ronda de control o hallazgo del agente siempre activo en la espina auditable.",
  pieza: 6,
  roles: ["service_agent"],
  entrada: z
    .object({
      resumen: z.string().trim().min(1).max(600),
      referencias: z
        .array(z.string().trim().min(1).max(160))
        .max(20)
        .default([]),
    })
    .strict(),
});

/**
 * Traza durable de un mensaje de canal externo (WhatsApp).
 * Nunca admite texto libre de usuarios ni de un modelo: solo metadatos
 * cerrados, hash SHA-256 del remitente, pares `(kind, key)` del servidor,
 * longitud y hash SHA-256 de la respuesta renderizada por el servidor, y
 * el cuerpo determinista de plantilla en la transición `enviando`.
 */
export const agenteMensaje = definirAccion({
  id: "agente.mensaje",
  titulo: "Registrar mensaje del agente",
  descripcion:
    "Admite, reclama con arrendamiento, registra intención de envío o cierra un mensaje de canal externo con metadatos cerrados, hash de destinatario, SHA-256 de respuesta y pares (kind, key).",
  pieza: 6,
  roles: ["service_agent"],
  entrada: z
    .object({
      canal: z.enum(["whatsapp"]),
      direccion: z.enum(["entrante", "saliente"]),
      rol: z.enum([
        "publico",
        "coordinador",
        "ordenador",
        "aprobador",
        "receptor",
        "auditor",
      ]),
      destinatarioHash: z
        .string()
        .trim()
        .regex(
          HASH_SHA256_HEX,
          "destinatarioHash debe ser un hash hexadecimal de 64 caracteres, nunca un número telefónico",
        ),
      idProveedor: z.string().trim().min(1).max(160),
      estadoEntrega: z.enum(ESTADOS_MENSAJE_AGENTE),
      intencion: z.enum(INTENCIONES_MENSAJE_AGENTE),
      longitudTexto: z.number().int().min(0).max(100_000),
      hashRespuesta: z.string().trim().regex(HASH_SHA256_HEX).optional(),
      enlaces: z.array(parEnlaceSchema).max(10).default([]),
      marcaProveedorMs: z.number().int().min(0).optional(),
      idSalidaProveedor: z.string().trim().min(1).max(160).optional(),
      tokenReclamo: z.string().trim().min(8).max(120).optional(),
      arrendamientoMs: z.number().int().min(100).max(600_000).optional(),
      plantilla: z.string().trim().min(1).max(80).optional(),
      versionPlantilla: z.string().trim().min(1).max(40).optional(),
      parametros: z.record(z.string().max(40), z.string().max(120)).optional(),
      hechos: z
        .union([
          z.array(z.string().max(500)).max(200),
          z.record(z.string().max(80), z.unknown()),
        ])
        .optional(),
      trazaRespuesta: z.record(z.string().max(80), z.unknown()).optional(),
      cuerpoRenderizado: z
        .string()
        .min(1)
        .max(LARGO_MAXIMO_MENSAJE_AGENTE)
        .optional(),
      usoModelo: z.boolean().optional(),
    })
    .strict()
    .refine(
      (m) =>
        m.estadoEntrega !== "recibido" ||
        (m.direccion === "saliente") === m.idProveedor.startsWith("proactivo:"),
      {
        message: "Solo los avisos salientes se admiten con prefijo proactivo:",
        path: ["idProveedor"],
      },
    ),
});

export const agenteVerificar = definirAccion({
  id: "agente.verificar",
  titulo: "Consultar una fuente para el proveedor inscrito",
  descripcion: "Registra evidencia sin modificar el proveedor ni mover dinero.",
  pieza: 3,
  roles: ["service_agent"],
  entrada: z.strictObject({
    proveedorId: z.uuid(),
    fuente: z.enum([
      "rues",
      "procuraduria",
      "secop_sanciones",
      "dian",
      "contraloria",
    ]),
  }),
});

export const ACCIONES_AGENTE = [agenteNota, agenteMensaje, agenteVerificar];
