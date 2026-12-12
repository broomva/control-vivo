import { readFile } from "node:fs/promises";
import { join } from "node:path";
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
export async function instantanea() {
  try {
    const meta = await leer("meta");
    const [contratos, flujo, semanas, proveedores, territorio] =
      await Promise.all([
        leer("contratos"),
        leer("flujo"),
        leer("semanas"),
        leer("proveedores"),
        leer("territorio"),
      ]);
    return {
      datos: { meta, contratos, flujo, semanas, proveedores, territorio },
      real: true,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const { muestra } = await import("./__fixtures__/sismo");
    return { datos: muestra, real: false };
  }
}
