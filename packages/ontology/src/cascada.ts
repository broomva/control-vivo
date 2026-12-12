import {
  BPS_TOTAL,
  estadoCupo,
  repartoValido,
  type SaldoRubro,
  topeCop,
  usadoCop,
} from "./cupo";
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

type Fuente = { desdeRubroId: string; disponibles: number };

function fuentesDisponibles(
  total: Cop,
  rubros: readonly RubroCascada[],
): Fuente[] {
  if (total === 0n) return [];
  return [...rubros]
    .sort(
      (a, b) =>
        Number(b.esReserva) - Number(a.esReserva) || b.urgencia - a.urgencia,
    )
    .map((rubro) => ({
      desdeRubroId: rubro.rubroId,
      disponibles:
        rubro.topeBps -
        Math.max(rubro.pisoBps, bpsNecesarios(total, usadoCop(rubro))),
    }))
    .filter((f) => f.disponibles > 0);
}

// Descuenta de la propuesta local, sin cambiar los rubros de entrada.
function tomar(fuentes: Fuente[], pendientes: number): PropuestaRescate {
  const movimientos: PropuestaRescate["movimientos"] = [];
  for (const fuente of fuentes) {
    if (pendientes === 0) break;
    const bps = Math.min(pendientes, fuente.disponibles);
    if (bps <= 0) continue;
    movimientos.push({ desdeRubroId: fuente.desdeRubroId, bps });
    fuente.disponibles -= bps;
    pendientes -= bps;
  }
  return { suficiente: pendientes === 0, movimientos };
}

export function proponerRescate(
  totalCop: Cop,
  rubros: readonly RubroCascada[],
  rubroId: string,
  faltanteCop: Cop,
): PropuestaRescate {
  const destino = rubros.find((rubro) => rubro.rubroId === rubroId);
  if (!destino || totalCop === 0n || faltanteCop <= 0n) {
    return { suficiente: !!destino && faltanteCop === 0n, movimientos: [] };
  }
  // Redondear el objetivo completo aprovecha la fracción de peso del tope actual.
  const objetivo = topeCop(totalCop, destino.topeBps) + faltanteCop;
  const fuentes = fuentesDisponibles(
    totalCop,
    rubros.filter((r) => r.rubroId !== rubroId),
  );
  return tomar(fuentes, bpsNecesarios(totalCop, objetivo) - destino.topeBps);
}

export interface RescateConjunto {
  suficiente: boolean;
  faltanteCop: string;
  movimientos: { desdeRubroId: string; haciaRubroId: string; bps: number }[];
}

/** Un retiro comparte las mismas fuentes entre todos los rubros congelados.
 * En empates se conserva el orden de entrada (por código en el kernel).
 */
export function proponerRescateConjunto(
  totalCop: Cop,
  rubros: readonly RubroCascada[],
): RescateConjunto {
  // Si el reparto es inconsistente, el retiro sigue adelante pero no se
  // proponen movimientos que topes.reasignar tendría que rechazar.
  const fuentes = repartoValido(rubros.map((r) => r.topeBps))
    ? fuentesDisponibles(totalCop, rubros)
    : [];
  const destinos = rubros
    .filter((r) => estadoCupo(totalCop, r).congelado)
    .sort((a, b) => a.urgencia - b.urgencia);
  const movimientos: RescateConjunto["movimientos"] = [];
  let faltante = 0n;
  for (const destino of destinos) {
    const necesarios =
      bpsNecesarios(totalCop, usadoCop(destino)) - destino.topeBps;
    const propuesta = tomar(fuentes, necesarios);
    let topeBps = destino.topeBps;
    for (const paso of propuesta.movimientos) {
      movimientos.push({ ...paso, haciaRubroId: destino.rubroId });
      topeBps += paso.bps;
    }
    // La suma de pesos se calcula después del redondeo de cada nuevo tope.
    faltante += estadoCupo(totalCop, { ...destino, topeBps }).sinRespaldoCop;
  }
  return {
    suficiente: faltante === 0n,
    faltanteCop: faltante.toString(),
    movimientos,
  };
}
