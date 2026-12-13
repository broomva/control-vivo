/** Lectura del cuadre por rubro. Los montos viajan como texto en pesos enteros. */

export const PERFILES = ["ungrd_fngrd", "fondo_milagro", "pnud_popp"] as const;
export type Perfil = (typeof PERFILES)[number];

export const TIPOS_ACTOR = ["publico", "privado", "ong", "cooperante"] as const;
export type TipoActor = (typeof TIPOS_ACTOR)[number];

export interface TableroRubro {
  rubroId: string;
  codigo: string;
  nombre: string;
  frente: string;
  esReserva: boolean;
  topeBps: number;
  topeCop: string;
  apartadaCop: string;
  contratadaCop: string;
  pagadaCop: string;
  disponibleCop: string;
  sinRespaldoCop: string;
  congelado: boolean;
}

export interface Tablero {
  workspaceId: string;
  nombre: string;
  perfil: Perfil;
  /** Total comprometido por todos los actores: la base de todos los topes. */
  totalComprometidoCop: string;
  rubros: TableroRubro[];
  /**
   * Facturado con soporte validado sobre asignaciones vivas: nunca incluye una
   * factura en revisión, rechazada o de una asignación anulada.
   */
  facturadoCop: string;
  /** Facturas retenidas en revisión por un control: aún no son facturado. */
  facturadoEnRevisionCop: string;
  alertasAbiertas: number;
  actualizadoEn: string;
}
