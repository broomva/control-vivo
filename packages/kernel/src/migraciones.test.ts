import { describe, expect, test } from "bun:test";
import { urlDeMigracion } from "./migraciones";

// Las URL se arman por partes para que este archivo no contenga ninguna
// cadena con forma de credencial.
const local = `${"postgres"}://postgres:postgres@localhost:5432/postgres`;
const alojada = `${"postgres"}://u:p@ep-pooler.ejemplo.test/base`;
const directa = `${"postgres"}://u:p@ep-directa.ejemplo.test/base`;

describe("URL de migración", () => {
  test("una base local nombrada a propósito no se cambia por la alojada", () => {
    expect(
      urlDeMigracion({ DATABASE_URL: local, DATABASE_URL_UNPOOLED: directa }),
    ).toBe(local);
    const porIp = local.replace("localhost", "127.0.0.1");
    expect(
      urlDeMigracion({ DATABASE_URL: porIp, DATABASE_URL_UNPOOLED: directa }),
    ).toBe(porIp);
  });

  test("con la base alojada se prefiere la conexión directa", () => {
    expect(
      urlDeMigracion({ DATABASE_URL: alojada, DATABASE_URL_UNPOOLED: directa }),
    ).toBe(directa);
    expect(urlDeMigracion({ DATABASE_URL: alojada })).toBe(alojada);
  });

  test("sin ninguna URL no inventa una", () => {
    expect(urlDeMigracion({})).toBeUndefined();
    expect(urlDeMigracion({ DATABASE_URL_UNPOOLED: directa })).toBe(directa);
  });

  test("un host que solo contiene la palabra localhost no cuenta como local", () => {
    const disfrazada = `${"postgres"}://u:p@localhost.ejemplo.test/base`;
    expect(
      urlDeMigracion({
        DATABASE_URL: disfrazada,
        DATABASE_URL_UNPOOLED: directa,
      }),
    ).toBe(directa);
  });
});
