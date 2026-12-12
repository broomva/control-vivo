import { BPS_TOTAL, type SaldoRubro, topeCop, usadoCop } from "./cupo";
import type { Cop } from "./dinero";

export interface RubroCascada extends SaldoRubro {
  rubroId: string;
  esReserva: boolean;
  urgencia: number;
  pisoBps: number;
}

export interface PropuestaRescate {
  suficiente: boolean;
  movimientos: { desdeRubroId: string; bps: number }[];
}

// Inversa del tope redondeado hacia abajo. El mínimo se redondea hacia arriba.
function bpsNecesarios(total: Cop, monto: Cop): number {
  if (monto > total) return BPS_TOTAL + 1;
  return Number((monto * BigInt(BPS_TOTAL) + total - 1n) / total);
}

export function proponerRescate(
  totalCop: Cop,
  rubros: readonly RubroCascada[],
  rubroId: string,
  faltanteCop: Cop,
): PropuestaRescate {
  const movimientos: PropuestaRescate["movimientos"] = [];
  const destino = rubros.find((rubro) => rubro.rubroId === rubroId);
  if (!destino || totalCop === 0n || faltanteCop <= 0n) {
    return { suficiente: !!destino && faltanteCop === 0n, movimientos };
  }
  // Redondear el objetivo completo aprovecha la fracción de peso del tope actual.
  const objetivo = topeCop(totalCop, destino.topeBps) + faltanteCop;
  let pendientes = bpsNecesarios(totalCop, objetivo) - destino.topeBps;
  const fuentes = rubros
    .filter((rubro) => rubro.rubroId !== rubroId)
    .sort(
      (a, b) =>
        Number(b.esReserva) - Number(a.esReserva) || b.urgencia - a.urgencia,
    );
  for (const fuente of fuentes) {
    const minimo = Math.max(
      fuente.pisoBps,
      bpsNecesarios(totalCop, usadoCop(fuente)),
    );
    const bps = Math.min(pendientes, fuente.topeBps - minimo);
    if (bps <= 0) continue;
    movimientos.push({ desdeRubroId: fuente.rubroId, bps });
    pendientes -= bps;
    if (pendientes === 0) break;
  }
  return { suficiente: pendientes === 0, movimientos };
}
