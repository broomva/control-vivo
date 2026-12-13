import { z } from "zod";
import { definirAccion } from "./contrato";

/** Código estable de la alerta tipo aviso generada por agente.nota. */
export const CODIGO_ALERTA_NOTA_AGENTE = "AGENTE_NOTA";

/** Código estable de la alerta tipo aviso generada por agente.mensaje. */
export const CODIGO_ALERTA_MENSAJE_AGENTE = "AGENTE_MENSAJE";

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

/**
 * Registro auditable de cada mensaje entrante o saliente del agente en canales
 * externos (como WhatsApp). Exige hash HMAC-SHA256 del destinatario (nunca el
 * número telefónico), acota resumen y enlaces, y es idempotente sobre
 * `idProveedor`.
 */
export const agenteMensaje = definirAccion({
  id: "agente.mensaje",
  titulo: "Registrar mensaje del agente",
  descripcion:
    "Deja constancia en la espina de un mensaje entrante o saliente del agente con destinatario anonimizado por hash y los enlaces entregados.",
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
      resumen: z.string().trim().min(1).max(600),
      enlaces: z.array(z.string().trim().min(1).max(300)).max(10).default([]),
      idProveedor: z.string().trim().min(1).max(160),
      estadoEntrega: z
        .enum([
          "recibido",
          "enviado",
          "fuera_de_ventana_24h",
          "limite_tasa",
          "error_envio",
        ])
        .default("enviado"),
    })
    .strict(),
});

export const ACCIONES_AGENTE = [agenteNota, agenteMensaje];
