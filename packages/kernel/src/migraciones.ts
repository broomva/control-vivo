import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "pg";
import { esquema } from "./db";

const CARPETA = join(import.meta.dir, "..", "migrations");

/** El host de una URL, o "" si no se puede leer. Solo sirve para rechazar. */
function anfitrion(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

/**
 * La URL para DDL es DATABASE_URL: la misma por la que van las consultas. Aquí
 * no se elige nunca otra base y no se lee ninguna otra variable, así que una
 * base local nombrada a propósito no puede cambiarse por la alojada.
 *
 * Un pooler en modo transacción pierde el `search_path` entre sentencias. Si
 * la URL pasa por uno, se rechaza (no se redirige) y el mensaje dice qué hacer.
 */
export function urlDeDdl(
  entorno: Record<string, string | undefined> = process.env,
): string {
  const url = entorno.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL no está definida");
  }
  if (/-pooler(\.|$)/i.test(anfitrion(url))) {
    throw new Error(
      "DATABASE_URL pasa por un pooler y el DDL necesita conexión directa. " +
        "Base alojada: `bun run db:migrate --directa`. " +
        "Desarrollo y pruebas: una base local (ver .env.example).",
    );
  }
  return url;
}

/**
 * `--directa` es la única forma de migrar por DATABASE_URL_UNPOOLED, y la
 * escribe a propósito quien migra la base alojada. Devuelve el entorno con el
 * que debe correr la migración; sin la opción, lo devuelve igual.
 */
export function entornoDeMigracion(
  argumentos: readonly string[],
  entorno: Record<string, string | undefined> = process.env,
): Record<string, string | undefined> {
  if (!argumentos.includes("--directa")) {
    return entorno;
  }
  const directa = entorno.DATABASE_URL_UNPOOLED;
  if (!directa) {
    throw new Error("--directa necesita DATABASE_URL_UNPOOLED");
  }
  return { ...entorno, DATABASE_URL: directa };
}

/**
 * Aplica en orden los .sql que falten, en el esquema vigente de la base que
 * nombra DATABASE_URL.
 */
export async function migrar(
  entorno: Record<string, string | undefined> = process.env,
): Promise<string[]> {
  const url = urlDeDdl(entorno);
  const nombre = esquema();
  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  try {
    await cliente.query(`create schema if not exists "${nombre}"`);
    await cliente.query(`set search_path to "${nombre}", public`);
    await cliente.query(
      "create table if not exists _migraciones (archivo text primary key, aplicada_en timestamptz not null default now())",
    );
    const hechas = await cliente.query<{ archivo: string }>(
      "select archivo from _migraciones",
    );
    const aplicadas = new Set(hechas.rows.map((fila) => fila.archivo));
    const archivos = (await readdir(CARPETA))
      .filter((archivo) => archivo.endsWith(".sql"))
      .sort();
    const nuevas: string[] = [];
    for (const archivo of archivos) {
      if (aplicadas.has(archivo)) {
        continue;
      }
      const sql = await readFile(join(CARPETA, archivo), "utf8");
      await cliente.query("begin");
      try {
        await cliente.query(sql);
        await cliente.query("insert into _migraciones (archivo) values ($1)", [
          archivo,
        ]);
        await cliente.query("commit");
      } catch (error) {
        await cliente.query("rollback");
        throw error;
      }
      nuevas.push(archivo);
    }
    return nuevas;
  } finally {
    await cliente.end();
  }
}

/** Borra un esquema desechable de pruebas. Se niega a tocar `public`. */
export async function borrarEsquemaDePrueba(nombre: string): Promise<void> {
  if (!/^test_[a-z0-9_]{1,50}$/.test(nombre)) {
    throw new Error(`Solo se borran esquemas de prueba: ${nombre}`);
  }
  const url = urlDeDdl();
  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  try {
    await cliente.query(`drop schema if exists "${nombre}" cascade`);
  } finally {
    await cliente.end();
  }
}
