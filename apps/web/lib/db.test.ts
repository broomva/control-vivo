import { expect, test } from "bun:test";
import { prepararBaseDePrueba } from "../../../packages/kernel/src/pruebas";
import { crearPoolAuth } from "./db";

test("con esquema usa la conexión directa y resuelve auth_user desde el inicio", async () => {
  const base = await prepararBaseDePrueba();
  const pool = crearPoolAuth({
    ...process.env,
    DATABASE_URL: "postgres://127.0.0.1:1/pooler",
    DATABASE_URL_UNPOOLED: process.env.DATABASE_URL,
  });
  try {
    expect(pool.options.connectionString === process.env.DATABASE_URL).toBe(
      true,
    );
    expect(pool.options.options).toBe(`-c search_path=${base.esquema},public`);
    expect(pool.options.max).toBe(3);
    const { rows } = await pool.query(
      `SELECT n.nspname AS esquema
       FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
       WHERE c.oid = 'auth_user'::regclass`,
    );
    expect(rows).toEqual([{ esquema: base.esquema }]);
  } finally {
    await pool.end();
    await base.cerrar();
  }
});

test("sin esquema válido mantiene la conexión habitual sin options", async () => {
  for (const esquema of [undefined, "esquema-invalido"]) {
    const pool = crearPoolAuth({
      ...process.env,
      CONTROL_VIVO_SCHEMA: esquema,
      DATABASE_URL: "postgres://localhost/pooler",
      DATABASE_URL_UNPOOLED: "postgres://localhost/directa",
    });
    expect(pool.options.connectionString).toBe("postgres://localhost/pooler");
    expect(pool.options.options).toBeUndefined();
    expect(pool.options.max).toBe(3);
    await pool.end();
  }
});

test("sin URL directa conserva DATABASE_URL y el esquema local", async () => {
  const pool = crearPoolAuth({
    ...process.env,
    CONTROL_VIVO_SCHEMA: "test_acceso",
    DATABASE_URL: "postgres://localhost/local",
    DATABASE_URL_UNPOOLED: undefined,
  });
  expect(pool.options.connectionString).toBe("postgres://localhost/local");
  expect(pool.options.options).toBe("-c search_path=test_acceso,public");
  await pool.end();
});
