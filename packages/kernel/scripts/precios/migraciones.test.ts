import { afterAll, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { borrarEsquemaDePrueba } from "../../src/migraciones";
import { migrarPrecios } from "./migraciones";

const PLAZO_MS = 60_000;
const nombre = `test_${randomBytes(6).toString("hex")}`;
const anterior = process.env.CONTROL_VIVO_SCHEMA;

afterAll(async () => {
  if (anterior === undefined) {
    delete process.env.CONTROL_VIVO_SCHEMA;
  } else {
    process.env.CONTROL_VIVO_SCHEMA = anterior;
  }
  await borrarEsquemaDePrueba(nombre);
}, PLAZO_MS);

test(
  "con un esquema que no existe, la tabla queda en ese esquema y no en public",
  async () => {
    process.env.CONTROL_VIVO_SCHEMA = nombre;
    const hechas = await migrarPrecios();
    expect(hechas.map((h) => h.archivo)).toContain(
      "040_precios_referencia.sql",
    );
    const cliente = new Client({
      connectionString:
        process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL,
    });
    await cliente.connect();
    try {
      const fila = await cliente.query<{ tabla: string | null }>(
        "select to_regclass($1)::text as tabla",
        [`"${nombre}".precios_referencia`],
      );
      expect(fila.rows[0].tabla).not.toBeNull();
    } finally {
      await cliente.end();
    }
  },
  PLAZO_MS,
);
