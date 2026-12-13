import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  esquemaNecesidad,
  validarProveedores,
  validarReproduccion,
} from "./opcionales";
import type { Sismo } from "./sismo";

async function leer<K extends keyof Sismo>(archivo: K): Promise<Sismo[K]> {
  const ruta = join(
    process.cwd(),
    "public",
    "datos",
    "sismo",
    `${archivo}.json`,
  );
  return JSON.parse(await readFile(ruta, "utf8"));
}
// Un archivo opcional ausente o dañado no impide consultar el corte de SECOP.
async function opcional(
  archivo: "reproduccion" | "necesidad",
): Promise<unknown> {
  try {
    return await leer(archivo);
  } catch {
    return undefined;
  }
}
export async function instantanea(): Promise<Sismo | null> {
  try {
    const meta = await leer("meta");
    const [
      contratos,
      flujo,
      semanas,
      proveedores,
      territorio,
      motor,
      contexto,
    ] = await Promise.all([
      leer("contratos"),
      leer("flujo"),
      leer("semanas"),
      leer("proveedores"),
      leer("territorio"),
      opcional("reproduccion"),
      opcional("necesidad"),
    ]);
    const reproduccion = validarReproduccion(motor, meta.corteDatos, contratos);
    const necesidad = esquemaNecesidad.safeParse(contexto).data;
    if (necesidad) {
      const sedes = new Set(territorio.map((t) => t.divipola));
      necesidad.municipios = necesidad.municipios.filter((m) =>
        sedes.has(m.codigo),
      );
    }
    return {
      meta,
      contratos,
      flujo,
      semanas,
      proveedores: validarProveedores(proveedores, meta.fuentes),
      territorio,
      reproduccion,
      necesidad,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return null;
  }
}
