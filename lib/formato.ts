/**
 * Formato de montos y porcentajes para la interfaz. Los montos llegan como
 * texto en pesos enteros y se agrupan como texto: ninguna cifra de dinero pasa
 * por `Number`. Las proporciones de las barras se calculan con BigInt.
 */

const DIGITOS = /^\d+$/;

/** "1234567" → "$ 1.234.567". Un texto que no es monto se devuelve igual. */
export function formatearCop(texto: string): string {
  const negativo = texto.startsWith("-");
  const cuerpo = negativo ? texto.slice(1) : texto;
  if (!DIGITOS.test(cuerpo)) {
    return texto;
  }
  const limpio = cuerpo.replace(/^0+(?=\d)/, "");
  const agrupado = limpio.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${negativo && limpio !== "0" ? "−" : ""}$ ${agrupado}`;
}

/** Quita separadores que una persona escribe ("1.500.000", "$ 2 000"). */
export function normalizarMonto(texto: string): string {
  return texto.replace(/[\s.$]/g, "");
}

/** Puntos básicos a porcentaje: 1500 → "15 %", 1250 → "12,5 %". */
export function formatearPorcentaje(bps: number): string {
  const entero = Math.trunc(bps / 100);
  const resto = Math.abs(bps % 100);
  if (resto === 0) {
    return `${entero} %`;
  }
  const decimales = String(resto).padStart(2, "0").replace(/0$/, "");
  return `${entero},${decimales} %`;
}

/** parte / total en puntos básicos (0 a 10 000), sin pasar por flotantes. */
export function proporcionBps(parte: string, total: string): number {
  const p = BigInt(parte);
  const t = BigInt(total);
  if (t <= 0n || p <= 0n) {
    return 0;
  }
  const bps = (p * 10_000n) / t;
  return Number(bps > 10_000n ? 10_000n : bps);
}

/** Suma de montos en texto, con BigInt. */
export function sumarCop(...montos: string[]): string {
  return montos.reduce((suma, monto) => suma + BigInt(monto), 0n).toString();
}

/** El mayor de dos montos en texto. */
export function mayorCop(a: string, b: string): string {
  return BigInt(a) >= BigInt(b) ? a : b;
}

const FECHA = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "America/Bogota",
});

export function formatearFecha(iso: string | Date): string {
  return FECHA.format(typeof iso === "string" ? new Date(iso) : iso);
}
