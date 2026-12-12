import { describe, expect, test } from "bun:test";
import { urlDeMigracion } from "./migraciones";

// Las URL se arman por partes para que este archivo no contenga ninguna
// cadena con forma de credencial.
const pg = "postgres";
const alojada = `${pg}://u:p@ep-abc-pooler.region.ejemplo.test/base`;
const directa = `${pg}://u:p@ep-abc.region.ejemplo.test/base`;

const LOCALES = [
  `${pg}://postgres:postgres@localhost:5432/postgres`,
  `${pg}://postgres:postgres@127.0.0.1:5432/postgres`,
  `${pg}://postgres:postgres@[::1]:5432/postgres`,
  `${pg}://localhost:5432/postgres`,
  `${pg}://localhost/postgres`,
  `${pg}://postgres:postgres@localhost`,
  `${pg}://postgres:postgres@localhost?sslmode=disable`,
  `${pg}://postgres:postgres@LOCALHOST:5432/postgres`,
  `${pg}:///postgres`,
  `${pg}:///postgres?host=/var/run/postgresql`,
  `${pg}ql://postgres:postgres@localhost:5432/base`,
];

describe("URL de migración", () => {
  for (const local of LOCALES) {
    test(`una base local no se cambia por la alojada: ${local.replace(/:\/\/[^@/]*@/, "://…@")}`, () => {
      expect(
        urlDeMigracion({ DATABASE_URL: local, DATABASE_URL_UNPOOLED: directa }),
      ).toBe(local);
    });
  }

  test("con el pooler de la misma base se prefiere la conexión directa", () => {
    expect(
      urlDeMigracion({ DATABASE_URL: alojada, DATABASE_URL_UNPOOLED: directa }),
    ).toBe(directa);
    expect(urlDeMigracion({ DATABASE_URL: alojada })).toBe(alojada);
    const conRuido = `${alojada}?application_name=@localhost/`;
    expect(
      urlDeMigracion({
        DATABASE_URL: conRuido,
        DATABASE_URL_UNPOOLED: directa,
      }),
    ).toBe(directa);
  });

  test("una directa de otro servidor o de otra base no se usa", () => {
    const otroServidor = `${pg}://u:p@ep-xyz.region.ejemplo.test/base`;
    const otraBase = `${pg}://u:p@ep-abc.region.ejemplo.test/otra`;
    const disfrazada = `${pg}://u:p@localhost.ejemplo.test/base`;
    for (const ajena of [otroServidor, otraBase]) {
      expect(
        urlDeMigracion({ DATABASE_URL: alojada, DATABASE_URL_UNPOOLED: ajena }),
      ).toBe(alojada);
    }
    expect(
      urlDeMigracion({
        DATABASE_URL: disfrazada,
        DATABASE_URL_UNPOOLED: directa,
      }),
    ).toBe(disfrazada);
  });

  test("una URL que no se puede leer se queda como está", () => {
    expect(
      urlDeMigracion({
        DATABASE_URL: "no es una url",
        DATABASE_URL_UNPOOLED: directa,
      }),
    ).toBe("no es una url");
  });

  test("una variable vacía cuenta como ausente", () => {
    expect(
      urlDeMigracion({ DATABASE_URL: alojada, DATABASE_URL_UNPOOLED: "" }),
    ).toBe(alojada);
    expect(
      urlDeMigracion({ DATABASE_URL: "", DATABASE_URL_UNPOOLED: "" }),
    ).toBeUndefined();
  });

  test("sin ninguna URL no inventa una", () => {
    expect(urlDeMigracion({})).toBeUndefined();
    expect(urlDeMigracion({ DATABASE_URL_UNPOOLED: directa })).toBe(directa);
  });
});
