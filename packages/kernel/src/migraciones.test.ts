import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { entornoDeMigracion, migrar, urlDeDdl } from "./migraciones";

// Las URL se arman por partes para que este archivo no contenga ninguna
// cadena con forma de credencial.
const pg = "postgres";
const alojada = `${pg}://u:p@ep-abc-pooler.region.ejemplo.test/base`;
const directa = `${pg}://u:p@ep-abc.region.ejemplo.test/base`;

const SIN_POOLER = [
  `${pg}://postgres:postgres@localhost:5432/postgres`,
  `${pg}://postgres:postgres@localhost:5433/postgres`,
  `${pg}://postgres:postgres@127.0.0.1:5432/postgres`,
  `${pg}://postgres:postgres@[::1]:5432/postgres`,
  `${pg}://localhost/postgres`,
  `${pg}://postgres:postgres@LOCALHOST`,
  `${pg}:///postgres?host=/var/run/postgresql`,
  `${pg}://u:p@ep-abc.region.ejemplo.test/base?host=localhost`,
  `socket://localhost/var/run/postgresql?db=local_test`,
  `${pg}://localhost/postgres?application_name=local-pooler.check`,
  directa,
  "no es una url",
];
const OTRAS = [
  undefined,
  "",
  directa,
  alojada,
  `${pg}://u:p@otro.ejemplo.test/otra`,
];

describe("URL para DDL", () => {
  test("es siempre DATABASE_URL, valga lo que valga la URL directa", () => {
    for (const url of SIN_POOLER) {
      for (const otra of OTRAS) {
        expect(
          urlDeDdl({ DATABASE_URL: url, DATABASE_URL_UNPOOLED: otra }),
        ).toBe(url);
      }
    }
  });

  test("por un pooler se rechaza; no se cambia por la directa", () => {
    for (const otra of OTRAS) {
      expect(() =>
        urlDeDdl({ DATABASE_URL: alojada, DATABASE_URL_UNPOOLED: otra }),
      ).toThrow("--directa");
    }
    expect(() => urlDeDdl({ DATABASE_URL: alojada.toUpperCase() })).toThrow(
      "pooler",
    );
  });

  test("sin DATABASE_URL falla aunque exista la directa", () => {
    expect(() => urlDeDdl({})).toThrow("DATABASE_URL no está definida");
    expect(() => urlDeDdl({ DATABASE_URL: "" })).toThrow();
    expect(() => urlDeDdl({ DATABASE_URL_UNPOOLED: directa })).toThrow(
      "DATABASE_URL no está definida",
    );
  });
});

describe("--directa", () => {
  test("sin la opción el entorno no cambia", () => {
    const entorno = { DATABASE_URL: alojada, DATABASE_URL_UNPOOLED: directa };
    expect(entornoDeMigracion([], entorno)).toBe(entorno);
    expect(entornoDeMigracion(["--otra"], entorno)).toBe(entorno);
  });

  test("con la opción la migración corre por la URL directa", () => {
    const entorno = entornoDeMigracion(["--directa"], {
      DATABASE_URL: alojada,
      DATABASE_URL_UNPOOLED: directa,
    });
    expect(entorno.DATABASE_URL).toBe(directa);
    expect(urlDeDdl(entorno)).toBe(directa);
  });

  test("con la opción y sin URL directa falla", () => {
    expect(() =>
      entornoDeMigracion(["--directa"], { DATABASE_URL: alojada }),
    ).toThrow("DATABASE_URL_UNPOOLED");
    expect(() =>
      entornoDeMigracion(["--directa"], {
        DATABASE_URL: alojada,
        DATABASE_URL_UNPOOLED: "",
      }),
    ).toThrow("DATABASE_URL_UNPOOLED");
  });
});

describe("el comando de migración", () => {
  const guion = join(import.meta.dir, "..", "scripts", "migrate.ts");
  // Una carpeta vacía: Bun no encuentra ahí ningún .env que rellene la variable.
  const correr = (entorno: Record<string, string>) =>
    Bun.spawnSync(["bun", guion], {
      cwd: mkdtempSync(join(tmpdir(), "cv-migrar-")),
      env: { PATH: process.env.PATH ?? "", ...entorno },
      stderr: "pipe",
    });

  test("sin DATABASE_URL termina con error y no intenta conectarse", () => {
    const salida = correr({});
    expect(salida.exitCode).not.toBe(0);
    expect(salida.stderr.toString()).toContain("DATABASE_URL no está definida");
  });

  test("por un pooler termina con el mensaje que nombra --directa", () => {
    const salida = correr({ DATABASE_URL: alojada });
    expect(salida.exitCode).not.toBe(0);
    expect(salida.stderr.toString()).toContain("--directa");
  });

  test("migrar() sin entorno utilizable falla antes de conectarse", async () => {
    await expect(migrar({})).rejects.toThrow("DATABASE_URL no está definida");
    await expect(migrar({ DATABASE_URL: alojada })).rejects.toThrow("pooler");
  });
});
