/** Pesos colombianos enteros. Nunca decimales en la ruta del dinero. */
export type Cop = bigint;

const MONTO = /^\d{1,18}$/;

export function esMontoTexto(texto: string): boolean {
  return MONTO.test(texto);
}

/** Convierte el texto que viaja por la API ("150000000") a pesos enteros. */
export function copDesdeTexto(texto: string): Cop {
  if (!MONTO.test(texto)) {
    throw new Error(`Monto inválido: "${texto}"`);
  }
  return BigInt(texto);
}

export function copATexto(monto: Cop): string {
  return monto.toString();
}

/** Estados del dinero dentro de un rubro. Lo libre no se guarda: se calcula. */
export const ESTADOS_DINERO = ["apartada", "contratada", "pagada"] as const;
export type EstadoDinero = (typeof ESTADOS_DINERO)[number];
