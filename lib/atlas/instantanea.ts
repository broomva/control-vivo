import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { mismoCorte } from "./reproduccion";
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
async function leerReproduccion() {
  try {
    return await leer("reproduccion");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return undefined;
  }
}
export async function instantanea(): Promise<Sismo | null> {
  try {
    const meta = await leer("meta");
    const [contratos, flujo, semanas, proveedores, territorio, motor] =
      await Promise.all([
        leer("contratos"),
        leer("flujo"),
        leer("semanas"),
        leer("proveedores"),
        leer("territorio"),
        leerReproduccion(),
      ]);
    const reproduccion =
      motor && mismoCorte(motor, meta.corteDatos, contratos)
        ? motor
        : undefined;
    return {
      meta,
      contratos,
      flujo,
      semanas,
      proveedores,
      territorio,
      reproduccion,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return null;
  }
}
