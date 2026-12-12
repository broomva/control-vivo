/**
 * ¿Se puede publicar el nombre de una parte (aportante o proveedor)?
 * Un solo clasificador para todas las lecturas que muestran nombres fuera de
 * la Mesa: el flujo de los fondos y el Atlas lo importan de aquí.
 *
 * En la duda, no: el nombre de una persona natural nunca se publica.
 */

/**
 * NIT de persona jurídica por su forma: nueve dígitos que empiezan por 8 o 9
 * (sin el dígito de verificación). Cualquier otro documento, o uno ilegible,
 * se trata como persona natural.
 */
export function esPersonaJuridica(documento: string): boolean {
  const base = documento.split("-")[0].replace(/\D/g, "");
  return /^[89]\d{8}$/.test(base);
}

export interface ParteIdentificada {
  /** NIT o documento, tal como quedó registrado. */
  documento: string;
  /**
   * Lo que la parte declaró al registrarse (`verificacion.tipoPersona` de un
   * proveedor). `null` o ausente si no declaró nada.
   */
  tipoPersona?: string | null;
}

/**
 * Sí solo si lo declarado no dice natural (ni es un valor desconocido) y el
 * documento tiene forma de NIT de persona jurídica. Primero lo declarado,
 * después la forma del documento.
 */
export function nombrePublicable(parte: ParteIdentificada): boolean {
  const declarado = parte.tipoPersona ?? null;
  if (declarado !== null && declarado !== "juridica") return false;
  return esPersonaJuridica(parte.documento);
}

export const ETIQUETA_PERSONAS_NATURALES = "Personas naturales";
