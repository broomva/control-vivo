import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  esquemaNecesidad,
  validarProveedores,
  validarReproduccion,
} from "./opcionales";
import type { Sismo } from "./sismo";

const archivosDisco: (keyof Sismo)[] = [
  "meta",
  "contratos",
  "flujo",
  "semanas",
  "proveedores",
  "territorio",
  "reproduccion",
  "necesidad",
];

let cacheDisco: { dir: string; firma: string; datos: Sismo } | null = null;

function carpetaSismo() {
  return join(process.cwd(), "public", "datos", "sismo");
}

function leerArchivo(archivo: keyof Sismo) {
  return readFile(join(carpetaSismo(), `${archivo}.json`), "utf8");
}

async function firmaDisco(dir: string) {
  const partes = await Promise.all(
    archivosDisco.map(async (archivo) => {
      try {
        const info = await stat(join(dir, `${archivo}.json`), {
          bigint: true,
        });
        return `${archivo}:${info.ino}:${info.size}:${info.mtimeNs}:${info.ctimeNs}`;
      } catch {
        return `${archivo}:-`;
      }
    }),
  );
  return partes.join("|");
}

export async function instantanea(cargar = leerArchivo): Promise<Sismo | null> {
  const dir = carpetaSismo();
  const firma = cargar === leerArchivo ? await firmaDisco(dir) : null;
  if (firma && cacheDisco?.dir === dir && cacheDisco.firma === firma)
    return cacheDisco.datos;
  async function leer<K extends keyof Sismo>(archivo: K): Promise<Sismo[K]> {
    return JSON.parse(await cargar(archivo));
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
    const datos: Sismo = {
      meta,
      contratos,
      flujo,
      semanas,
      proveedores: validarProveedores(proveedores, meta.fuentes),
      territorio,
      reproduccion,
      necesidad,
    };
    if (firma) cacheDisco = { dir, firma, datos };
    return datos;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return null;
  }
}
