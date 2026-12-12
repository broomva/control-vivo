import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "pg";
import { esquema } from "./db";

const CARPETA = join(import.meta.dir, "..", "migrations");

/** El host y la base a los que apunta una URL, o null si no se puede leer. */
function destino(url: string): { anfitrion: string; base: string } | null {
  try {
    const u = new URL(url);
    const porParametro = u.searchParams.get("host");
    return {
      anfitrion: (porParametro || u.hostname).toLowerCase(),
      base: u.pathname,
    };
  } catch {
    return null;
  }
}

/** `ep-abc-pooler.region.proveedor` y `ep-abc.region.proveedor` son el mismo servidor. */
const sinPooler = (anfitrion: string) =>
  anfitrion.replace(/-pooler(?=\.|$)/, "");

/**
 * La URL para DDL. Las consultas van siempre por DATABASE_URL; la conexión
 * directa (sin pooler) solo se usa cuando se puede comprobar que es la MISMA
 * base: mismo nombre y mismo host al quitar el sufijo del pooler. En cualquier
 * otro caso el DDL va a donde van las consultas. Así una base local, escrita
 * como sea, nunca se cambia por la alojada que quedó en un `.env.local`.
 */
export function urlDeMigracion(
  entorno: Record<string, string | undefined> = process.env,
): string | undefined {
  const url = entorno.DATABASE_URL || undefined;
  const directa = entorno.DATABASE_URL_UNPOOLED || undefined;
  if (!url || !directa) {
    return url ?? directa;
  }
  const a = destino(url);
  const b = destino(directa);
  const mismaBase =
    a !== null &&
    b !== null &&
    a.anfitrion !== "" &&
    a.base === b.base &&
    sinPooler(a.anfitrion) === sinPooler(b.anfitrion);
  return mismaBase ? directa : url;
}

/**
 * Aplica en orden los .sql que falten, en el esquema vigente. Usa la conexión
 * directa (sin pooler) cuando existe, porque corre DDL.
 */
export async function migrar(): Promise<string[]> {
  const url = urlDeMigracion();
  if (!url) {
    throw new Error("DATABASE_URL no está definida");
  }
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
  const url = urlDeMigracion();
  if (!url) {
    throw new Error("DATABASE_URL no está definida");
  }
  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  try {
    await cliente.query(`drop schema if exists "${nombre}" cascade`);
  } finally {
    await cliente.end();
  }
}
