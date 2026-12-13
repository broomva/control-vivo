import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Cuánto de los contratos del corte se puede unir, por el identificador del
 * contrato, con facturas y con registros de ejecución publicados. Se calcula
 * de los archivos al cargar; ningún conteo se escribe a mano.
 */
export interface CoberturaDeLaMeta {
  contratos: number;
  conFactura: number;
  conEntrega: number;
  conAmbas: number;
}

type Archivo = "contratos" | "facturas" | "entregas";

function leerArchivo(archivo: Archivo) {
  return readFile(
    join(process.cwd(), "public", "datos", "sismo", `${archivo}.json`),
    "utf8",
  );
}

export function coberturaDeLaMeta(
  contratos: readonly { id: string }[],
  facturas: { registros: readonly { id: string }[] },
  entregas: { registros: readonly { id: string }[] },
): CoberturaDeLaMeta {
  const ids = new Set(contratos.map((c) => c.id));
  const unidos = (registros: readonly { id: string }[]) =>
    new Set(registros.map((r) => r.id).filter((id) => ids.has(id)));
  const conFactura = unidos(facturas.registros);
  const conEntrega = unidos(entregas.registros);
  return {
    contratos: ids.size,
    conFactura: conFactura.size,
    conEntrega: conEntrega.size,
    conAmbas: [...conFactura].filter((id) => conEntrega.has(id)).length,
  };
}

/** Lee los tres archivos del corte; sin corte publicado, null. */
export async function leerCoberturaDeLaMeta(
  cargar: (archivo: Archivo) => Promise<string> = leerArchivo,
): Promise<CoberturaDeLaMeta | null> {
  try {
    const [contratos, facturas, entregas] = await Promise.all(
      (["contratos", "facturas", "entregas"] as const).map(async (a) =>
        JSON.parse(await cargar(a)),
      ),
    );
    return coberturaDeLaMeta(contratos, facturas, entregas);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return null;
  }
}
