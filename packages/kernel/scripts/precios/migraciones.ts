/**
 * Aplica solo las migraciones del carril de precios (040 a 049) al esquema
 * vigente, sin tocar las de otros carriles. Cada archivo es idempotente
 * (`if not exists`) y queda anotado en `_migraciones`, así que un
 * `db:migrate` posterior no lo repite.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "pg";
import { esquema } from "../../src/db";

const CARPETA = join(import.meta.dir, "..", "..", "migrations");

export interface MigracionPrecios {
  esquema: string;
  archivo: string;
  nueva: boolean;
}

export async function migrarPrecios(): Promise<MigracionPrecios[]> {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL no está definida");
  }
  const nombre = esquema();
  const archivos = (await readdir(CARPETA))
    .filter((archivo) => /^04\d_.*\.sql$/.test(archivo))
    .sort();
  const hechas: MigracionPrecios[] = [];
  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  try {
    // Como migraciones.ts del kernel: sin el esquema, search_path caería en public.
    await cliente.query(`create schema if not exists "${nombre}"`);
    await cliente.query(`set search_path to "${nombre}", public`);
    await cliente.query(
      "create table if not exists _migraciones (archivo text primary key, aplicada_en timestamptz not null default now())",
    );
    for (const archivo of archivos) {
      const sql = await readFile(join(CARPETA, archivo), "utf8");
      await cliente.query("begin");
      try {
        await cliente.query(sql);
        const anotada = await cliente.query(
          "insert into _migraciones (archivo) values ($1) on conflict (archivo) do nothing",
          [archivo],
        );
        await cliente.query("commit");
        hechas.push({
          esquema: nombre,
          archivo,
          nueva: Boolean(anotada.rowCount),
        });
      } catch (error) {
        await cliente.query("rollback");
        throw error;
      }
    }
  } finally {
    await cliente.end();
  }
  return hechas;
}
