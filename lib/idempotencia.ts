/**
 * Llave de idempotencia de un envío "Confirmar" desde la interfaz.
 *
 * Si la respuesta de un commit se pierde (red caída, error del servidor sin
 * cuerpo), no sabemos si quedó registrado. Reintentar el mismo formulario sin
 * cambios debe reutilizar la misma llave: el ejecutor devuelve el resultado
 * guardado en vez de hacer una segunda operación. La llave se suelta cuando
 * llega un resultado definitivo o cuando cambian la acción o los datos.
 */

export interface Pendiente {
  llave: string;
  firma: string;
}

/** Identifica un envío: misma acción y mismo payload, misma firma. */
export function firmaEnvio(actionId: string, payload: unknown): string {
  return JSON.stringify([actionId, payload ?? null]);
}

/** La llave para este envío: la pendiente si es el mismo, una nueva si no. */
export function elegirLlave(
  pendiente: Pendiente | null,
  firma: string,
  nueva: () => string,
): Pendiente {
  if (pendiente && pendiente.firma === firma) {
    return pendiente;
  }
  return { llave: nueva(), firma };
}

/**
 * Qué queda pendiente tras un intento. Definitivo = el servidor respondió con
 * un cuerpo que entendemos (un ResultadoAccion o un error con código).
 */
export function trasIntento(
  usada: Pendiente,
  definitivo: boolean,
): Pendiente | null {
  return definitivo ? null : usada;
}
