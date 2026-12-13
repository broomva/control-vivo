import { z } from "zod";
import { definirAccion } from "./contrato";

/** Código estable de la alerta tipo aviso generada por agente.nota. */
export const CODIGO_ALERTA_NOTA_AGENTE = "AGENTE_NOTA";

/** Código estable de la alerta tipo aviso generada por agente.mensaje. */
export const CODIGO_ALERTA_MENSAJE_AGENTE = "AGENTE_MENSAJE";

/** Estados del ciclo de vida durable de un mensaje de canal externo. */
export const ESTADOS_MENSAJE_AGENTE = [
  "recibido",
  "en_proceso",
  "enviando",
  "respondido",
  "rechazado_limite",
  "fallido",
] as const;

export type EstadoMensajeAgente = (typeof ESTADOS_MENSAJE_AGENTE)[number];

/** Etiquetas cerradas de intención / resultado (nunca texto libre). */
export const INTENCIONES_MENSAJE_AGENTE = [
  "consulta_publica",
  "consulta_mesa",
  "limite_tasa",
  "mensaje_antiguo",
  "arrendamiento_expirado",
  "sin_respuesta",
  "error_entrega",
] as const;

export type IntencionMensajeAgente =
  (typeof INTENCIONES_MENSAJE_AGENTE)[number];

/** Lista blanca cerrada de clases de enlace construidas por código. */
export const TIPOS_ENLACE_AGENTE = [
  "inicio",
  "inicio_rubro",
  "inicio_aportante",
  "inicio_estado",
  "constancia",
  "seguimiento",
  "atlas",
  "atlas_flujo",
  "atlas_territorio",
  "atlas_proveedores",
  "mesa",
  "mesa_alertas",
  "mesa_acciones",
  "mesa_espina",
  "mesa_atlas",
] as const;

export type TipoEnlaceAgente = (typeof TIPOS_ENLACE_AGENTE)[number];

/**
 * Nota de control del agente siempre activo. Solo `service_agent` puede
 * escribirla; deja un evento encadenado en la espina y una alerta `aviso`
 * con el resumen (excluida de la detección de cambios de la siguiente ronda).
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

const HASH_SHA256_HEX = /^[0-9a-f]{64}$/i;

const parEnlaceSchema = z
  .object({
    kind: z.enum(TIPOS_ENLACE_AGENTE),
    key: z.string().trim().min(1).max(120).nullable(),
  })
  .strict();

/**
 * Registro auditable y máquina de estados durable de cada mensaje en canales
 * externos (WhatsApp). Prohibido incluir texto escrito por personas, texto
 * generado por el modelo o URLs crudas: únicamente metadatos cerrados,
 * longitud, SHA-256 de la respuesta y pares `(kind, key)` construidos por
 * código a partir de lecturas reales del servidor.
 */
export const agenteMensaje = definirAccion({
  id: "agente.mensaje",
  titulo: "Registrar mensaje del agente",
  descripcion:
    "Admite, reclama con arrendamiento o cierra en estado terminal un mensaje de canal externo con metadatos cerrados, hash de destinatario, SHA-256 de respuesta y pares (kind, key).",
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
    })
    .strict(),
});

export const ACCIONES_AGENTE = [agenteNota, agenteMensaje];
