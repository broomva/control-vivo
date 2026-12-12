/**
 * Contrato de una acción: lo único que escribe en el sistema.
 *
 * POST /api/actions/:actionId  { payload, mode, idempotencyKey }
 *
 * `simulate` corre exactamente el mismo código dentro de una transacción que
 * siempre se revierte. `commit` deja un evento encadenado en la espina.
 */
import { z } from "zod";
import { esMontoTexto } from "../dinero";

export const ROLES = [
  "coordinador",
  "ordenador",
  "aprobador",
  "receptor",
  "auditor",
  "service_agent",
] as const;
export type Rol = (typeof ROLES)[number];

export const NIVELES_ALERTA = ["bloqueo", "revision", "aviso"] as const;
export type NivelAlerta = (typeof NIVELES_ALERTA)[number];

export interface Alerta {
  nivel: NivelAlerta;
  /** Código estable en mayúsculas, por ejemplo CUPO_EXCEDIDO. */
  codigo: string;
  /** Texto para una persona, en español. */
  mensaje: string;
  datos?: Record<string, unknown>;
}

export const MODOS = ["commit", "simulate"] as const;
export type Modo = (typeof MODOS)[number];

export const DECISIONES = ["permitido", "revision", "bloqueado"] as const;
export type Decision = (typeof DECISIONES)[number];

/** Las seis piezas del reto, para agrupar acciones en la interfaz. */
export const PIEZAS = {
  1: "Actores registrados",
  2: "Rubros y topes",
  3: "Proveedores validados",
  4: "Asignación con cupo",
  5: "Factura y recibido",
  6: "Cuadre permanente",
} as const;
export type Pieza = keyof typeof PIEZAS;

export interface DefinicionAccion<E extends z.ZodType = z.ZodType> {
  /** Identificador estable, por ejemplo "asignacion.crear". */
  id: string;
  titulo: string;
  descripcion: string;
  pieza: Pieza;
  roles: readonly Rol[];
  entrada: E;
}

export function definirAccion<E extends z.ZodType>(
  definicion: DefinicionAccion<E>,
): DefinicionAccion<E> {
  return definicion;
}

/** Monto en pesos enteros, como texto, para no perder precisión en JSON. */
export const montoCop = z
  .string()
  .refine(esMontoTexto, "Monto en pesos enteros, solo dígitos");

export const identificador = z.uuid();

export const solicitudAccion = z.object({
  payload: z.unknown(),
  mode: z.enum(MODOS),
  idempotencyKey: z.string().min(8).max(200),
});
export type SolicitudAccion = z.infer<typeof solicitudAccion>;

export interface ErrorAccion {
  codigo: string;
  mensaje: string;
}

export interface ResultadoAccion {
  ok: boolean;
  actionId: string;
  mode: Modo;
  decision: Decision;
  alertas: Alerta[];
  /** Datos propios de la acción. Los montos viajan como texto. */
  datos: Record<string, unknown>;
  /** Evento de la espina. Nulo en simulate. */
  eventoId: string | null;
  /** Verdadero si la misma idempotencyKey ya se había ejecutado. */
  repetido: boolean;
  error?: ErrorAccion;
}
