/**
 * Cuándo una factura cuenta como facturada. Definido una sola vez: el tablero,
 * el flujo de los fondos y cualquier otra lectura que muestre "facturado" lo
 * toman de aquí, para que ninguna cifra cuente una factura que otra excluye.
 *
 * - Facturada: soporte validado (`registrada` o `pagada`) sobre una asignación
 *   viva (no `anulada`).
 * - En revisión: retenida por un control (`en_revision`) sobre una asignación
 *   viva. No es facturado todavía; se muestra como cifra aparte.
 * - Rechazada, o sobre una asignación anulada: no cuenta en ninguna de las dos.
 *
 * Los controles de escritura (tope por asignación, factura parecida) y la
 * verificación del cuadre siguen mirando toda factura no rechazada: una
 * factura retenida también ocupa el monto de la asignación, y una factura viva
 * sobre una asignación anulada es un descuadre que debe alertar.
 */
import type { Tx } from "../db";

/**
 * SQL: la factura `f` cuenta como facturada. Exige la asignación `a` en la
 * consulta (unida por `f.asignacion_id`).
 */
export function facturaCuentaComoFacturada(f = "f", a = "a"): string {
  return `(${f}.estado in ('registrada', 'pagada') and ${a}.estado <> 'anulada')`;
}

/** SQL: la factura `f` está retenida en revisión sobre una asignación viva `a`. */
export function facturaEnRevision(f = "f", a = "a"): string {
  return `(${f}.estado = 'en_revision' and ${a}.estado <> 'anulada')`;
}

export interface TotalesFacturados {
  /** Soporte validado sobre asignaciones vivas. */
  facturadoCop: bigint;
  /** Retenido por un control, pendiente de decisión humana. */
  enRevisionCop: bigint;
}

/** Totales del espacio, en la transacción (e instantánea) de quien llama. */
export async function totalesFacturados(
  tx: Tx,
  workspaceId: string,
): Promise<TotalesFacturados> {
  const {
    rows: [fila],
  } = await tx.query<{ facturado: string; en_revision: string }>(
    `select coalesce(sum(f.monto_cop) filter (where ${facturaCuentaComoFacturada()}), 0)::text as facturado,
            coalesce(sum(f.monto_cop) filter (where ${facturaEnRevision()}), 0)::text as en_revision
       from facturas f
       join asignaciones a on a.id = f.asignacion_id and a.workspace_id = f.workspace_id
      where f.workspace_id = $1`,
    [workspaceId],
  );
  return {
    facturadoCop: BigInt(fila.facturado),
    enRevisionCop: BigInt(fila.en_revision),
  };
}
