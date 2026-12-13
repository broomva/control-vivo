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

const MONTO_PLANO = /^\d+$/;
const MONTO_AGRUPADO = /^\d{1,3}(\.\d{3})+$/;

export type MontoLeido =
  | { ok: true; valor: string }
  | { ok: false; mensaje: string };

/**
 * Lee un monto escrito por una persona. Acepta solo dígitos ("1500000") o
 * miles agrupados con punto en grupos de tres ("1.500.000"), con un "$"
 * opcional al inicio. Cualquier otra cosa se rechaza: nunca se adivina un
 * monto ("12.50" no es 1250 ni 12).
 */
export function leerMonto(texto: string): MontoLeido {
  const limpio = texto.trim().replace(/^\$\s*/, "");
  if (MONTO_PLANO.test(limpio) || MONTO_AGRUPADO.test(limpio)) {
    return { ok: true, valor: limpio.replaceAll(".", "") };
  }
  return {
    ok: false,
    mensaje:
      "Monto inválido: escribe pesos enteros, solo dígitos (1500000) o con puntos de miles cada tres cifras (1.500.000). Sin decimales.",
  };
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

/** Las barras no pueden exceder su ancho. La cifra sí puede superar el total. */
export function proporcionBps(parte: string, total: string): number {
  return limitarBps(avanceBps(parte, total) ?? 0);
}

export function limitarBps(bps: number): number {
  return Math.max(0, Math.min(10_000, bps));
}

/** Redondeo de mitad hacia arriba sin perder la distinción entre parcial, exacto y excedido. */
export function avanceBps(parte: string, total: string): number | null {
  const p = BigInt(parte);
  const t = BigInt(total);
  if (p <= 0n) return 0;
  if (t <= 0n) return null;
  if (p === t) return 10_000;
  const bps = (p * 10_000n + t / 2n) / t;
  if (bps === 10_000n) return p < t ? 9_999 : 10_001;
  return Number(bps || 1n);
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
