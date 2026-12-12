/**
 * Cupo dinámico por rubro.
 *
 * El tope de un rubro es un porcentaje (en puntos básicos) del total
 * comprometido por todos los actores, y ese total cambia cada vez que entra o
 * sale presupuesto. Por eso el tope en pesos nunca se guarda: se recalcula
 * desde el total vigente en cada lectura y dentro de cada transacción.
 *
 *   tope      = floor(total × bps / 10 000)
 *   usado     = apartada + contratada + pagada
 *   disponible  = max(tope − usado, 0)
 *   sinRespaldo = max(usado − tope, 0)
 *
 * Un rubro con sinRespaldo > 0 quedó por encima de su tope (el total bajó o le
 * quitaron porcentaje). Regla: queda congelado para asignaciones nuevas, lo ya
 * contratado y pagado no se borra, y el faltante se muestra como sin respaldo
 * hasta que entre presupuesto o se reasignen porcentajes.
 */
import type { Cop } from "./dinero";

export const BPS_TOTAL = 10_000;

export interface SaldoRubro {
  topeBps: number;
  apartadaCop: Cop;
  contratadaCop: Cop;
  pagadaCop: Cop;
}

export interface EstadoCupo {
  topeCop: Cop;
  usadoCop: Cop;
  disponibleCop: Cop;
  sinRespaldoCop: Cop;
  congelado: boolean;
}

export type DecisionCupo =
  | { permitido: true; disponibleDespuesCop: Cop }
  | {
      permitido: false;
      motivo: "CUPO_EXCEDIDO" | "RUBRO_CONGELADO";
      faltanteCop: Cop;
    };

function esBpsValido(bps: number): boolean {
  return Number.isInteger(bps) && bps >= 0 && bps <= BPS_TOTAL;
}

export function topeCop(totalCop: Cop, bps: number): Cop {
  if (!esBpsValido(bps)) {
    throw new Error(`Porcentaje inválido: ${bps} puntos básicos`);
  }
  if (totalCop < 0n) {
    throw new Error("El total comprometido no puede ser negativo");
  }
  return (totalCop * BigInt(bps)) / BigInt(BPS_TOTAL);
}

export function usadoCop(saldo: SaldoRubro): Cop {
  return saldo.apartadaCop + saldo.contratadaCop + saldo.pagadaCop;
}

export function estadoCupo(totalCop: Cop, saldo: SaldoRubro): EstadoCupo {
  const tope = topeCop(totalCop, saldo.topeBps);
  const usado = usadoCop(saldo);
  const disponible = tope > usado ? tope - usado : 0n;
  const sinRespaldo = usado > tope ? usado - tope : 0n;
  return {
    topeCop: tope,
    usadoCop: usado,
    disponibleCop: disponible,
    sinRespaldoCop: sinRespaldo,
    congelado: sinRespaldo > 0n,
  };
}

/** Decide si una asignación nueva cabe en el cupo vigente del rubro. */
export function evaluarAsignacion(
  totalCop: Cop,
  saldo: SaldoRubro,
  montoCop: Cop,
): DecisionCupo {
  if (montoCop <= 0n) {
    throw new Error("El monto de una asignación debe ser mayor que cero");
  }
  const estado = estadoCupo(totalCop, saldo);
  if (estado.congelado) {
    return {
      permitido: false,
      motivo: "RUBRO_CONGELADO",
      faltanteCop: estado.sinRespaldoCop + montoCop,
    };
  }
  if (montoCop > estado.disponibleCop) {
    return {
      permitido: false,
      motivo: "CUPO_EXCEDIDO",
      faltanteCop: montoCop - estado.disponibleCop,
    };
  }
  return {
    permitido: true,
    disponibleDespuesCop: estado.disponibleCop - montoCop,
  };
}

/** Un reparto de topes es válido si cada porcentaje es entero y suman 100 %. */
export function repartoValido(bps: readonly number[]): boolean {
  return (
    bps.every(esBpsValido) &&
    bps.reduce((suma, valor) => suma + valor, 0) === BPS_TOTAL
  );
}
