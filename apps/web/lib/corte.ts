import {
  leerUltimaSincronizacionSecop,
  type ReciboSincronizacionSecop,
} from "@control-vivo/kernel";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Formatea la frescura del último recibo exitoso de SECOP II en español plano.
 * Devuelve nulo si aún no existe recibo o si la fecha no es válida.
 */
export function formatearFrescuraSecop(
  sincronizadoEn: string | null | undefined,
  ahora: Date = new Date(),
): string | null {
  if (!sincronizadoEn) return null;
  const fecha = new Date(sincronizadoEn);
  if (Number.isNaN(fecha.getTime())) return null;
  const minutos = Math.max(
    0,
    Math.floor((ahora.getTime() - fecha.getTime()) / 60_000),
  );
  if (minutos < 60) {
    return `Actualizado desde SECOP II hace ${minutos} min`;
  }
  if (minutos < 1440) {
    const horas = Math.floor(minutos / 60);
    const resto = minutos % 60;
    return resto === 0
      ? `Actualizado desde SECOP II hace ${horas} h`
      : `Actualizado desde SECOP II hace ${horas} h ${resto} min`;
  }
  const dias = Math.floor(minutos / 1440);
  return `Actualizado desde SECOP II hace ${dias} ${dias === 1 ? "día" : "días"}`;
}

/**
 * Lee el último recibo exitoso de SECOP II desde PostgreSQL cuando hay base
 * configurada. En páginas públicas o compilación estática sin conexión devuelve
 * nulo para conservar el texto de respaldo del corte.
 */
export async function leerUltimaSincronizacionPublica(
  workspaceId?: string,
): Promise<ReciboSincronizacionSecop | null> {
  if (!process.env.DATABASE_URL?.trim()) return null;
  const envWs = (
    process.env.CONTROL_VIVO_CORTE_WORKSPACE ??
    process.env.CONTROL_VIVO_AGENTE_WORKSPACE ??
    ""
  ).trim();
  const objetivo = workspaceId?.trim() || (UUID.test(envWs) ? envWs : "");
  if (!objetivo) return null;
  try {
    return await leerUltimaSincronizacionSecop(objetivo);
  } catch {
    return null;
  }
}
