import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { conLectura } from "../src/db";
import { type BaseDePrueba, prepararBaseDePrueba } from "../src/pruebas";
import {
  aprovisionarCuentas,
  correosDeEntorno,
  NOMBRE_ESPACIO,
  principal,
  ROLES_CUENTA,
  ROTULOS,
} from "./cuentas";

let base: BaseDePrueba;
let carpeta: string;

const correos = Object.fromEntries(
  ROLES_CUENTA.map((rol) => [rol, `${rol}@cuentas.prueba.invalid`]),
);

beforeAll(async () => {
  base = await prepararBaseDePrueba();
  carpeta = mkdtempSync(join(tmpdir(), "cuentas-"));
});

afterAll(async () => {
  await base.cerrar();
});

function claves(archivo: string): string[] {
  return readFileSync(archivo, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((linea) => linea.split("\t")[2]);
}

const CONTEOS = `select (select count(*) from auth_user)::text || '/' ||
                (select count(*) from auth_account)::text || '/' ||
                (select count(*) from workspaces where nombre = $1)::text as n`;

describe("db:cuentas", () => {
  test("crea el espacio y una cuenta por rol, con rótulos y sin nombres de personas", async () => {
    const archivo = join(carpeta, "claves-1.txt");
    const resultado = await aprovisionarCuentas({
      correos,
      archivoClaves: archivo,
    });
    expect(resultado.espacioCreado).toBe(true);
    expect(resultado.cuentas.map((c) => c.rol)).toEqual([...ROLES_CUENTA]);
    const filas = await conLectura((tx) =>
      tx.query<{ email: string; name: string; rol: string; ws: string }>(
        `select email, name, rol, "workspaceId" as ws from auth_user order by email`,
      ),
    );
    const porCorreo = new Map(filas.rows.map((f) => [f.email, f]));
    for (const rol of ROLES_CUENTA) {
      const fila = porCorreo.get(correos[rol]);
      expect(fila?.name).toBe(ROTULOS[rol].nombre);
      expect(fila?.rol).toBe(ROTULOS[rol].rol);
      expect(fila?.ws).toBe(resultado.workspaceId);
    }
    // El evaluador solo lee: lleva las capacidades del auditor.
    expect(porCorreo.get(correos.evaluador)?.rol).toBe("auditor");
    const espacio = await conLectura((tx) =>
      tx.query("select 1 from workspaces where nombre = $1", [NOMBRE_ESPACIO]),
    );
    expect(espacio.rowCount).toBe(1);
  });

  test("las claves quedan en un archivo de permisos 600, distintas y fuertes", () => {
    const archivo = join(carpeta, "claves-1.txt");
    expect(statSync(archivo).mode & 0o777).toBe(0o600);
    const lista = claves(archivo);
    expect(lista).toHaveLength(ROLES_CUENTA.length);
    expect(new Set(lista).size).toBe(lista.length);
    for (const clave of lista) expect(clave.length).toBeGreaterThanOrEqual(32);
  });

  test("correrlo otra vez no agrega nada ni cambia las claves", async () => {
    const archivo = join(carpeta, "claves-2.txt");
    const antes = await conLectura((tx) =>
      tx.query<{ n: string }>(CONTEOS, [NOMBRE_ESPACIO]),
    );
    const resultado = await aprovisionarCuentas({
      correos,
      archivoClaves: archivo,
    });
    expect(resultado.espacioCreado).toBe(false);
    expect(resultado.cuentas.every((c) => c.estado === "existente")).toBe(true);
    const despues = await conLectura((tx) =>
      tx.query<{ n: string }>(CONTEOS, [NOMBRE_ESPACIO]),
    );
    expect(despues.rows[0].n).toBe(antes.rows[0].n);
    expect(() => statSync(archivo)).toThrow();
  });

  test("la salida lleva espacio, correos y roles, y ninguna clave", async () => {
    const archivo = join(carpeta, "claves-3.txt");
    const salida: string[] = [];
    const entorno = Object.fromEntries(
      ROLES_CUENTA.map((rol) => [
        `CONTROL_VIVO_CUENTA_${rol.toUpperCase()}`,
        correos[rol],
      ]),
    );
    const codigo = await principal(
      ["--claves", archivo, "--rotar"],
      entorno,
      (linea) => salida.push(linea),
    );
    expect(codigo).toBe(0);
    const texto = salida.join("\n");
    for (const rol of ROLES_CUENTA) {
      expect(texto).toContain(correos[rol]);
      expect(texto).toContain(rol);
    }
    for (const clave of claves(archivo)) {
      expect(texto).not.toContain(clave);
    }
  });

  test("el proceso real no imprime ninguna clave por stdout ni stderr", async () => {
    const archivo = join(carpeta, "claves-4.txt");
    const proceso = Bun.spawn(
      [
        "bun",
        join(import.meta.dir, "cuentas.ts"),
        "--claves",
        archivo,
        "--rotar",
        ...ROLES_CUENTA.map((rol) => `--${rol}=${correos[rol]}`),
      ],
      { env: { ...process.env }, stdout: "pipe", stderr: "pipe" },
    );
    const [salida, error] = await Promise.all([
      new Response(proceso.stdout).text(),
      new Response(proceso.stderr).text(),
    ]);
    expect(await proceso.exited).toBe(0);
    expect(salida).toContain(correos.coordinador);
    for (const clave of claves(archivo)) {
      expect(salida).not.toContain(clave);
      expect(error).not.toContain(clave);
    }
  });

  test("rechaza correos repetidos o inválidos y no inventa ninguno", async () => {
    const archivoClaves = join(carpeta, "claves-5.txt");
    await expect(
      aprovisionarCuentas({
        correos: { coordinador: "a@x.invalid", auditor: "a@x.invalid" },
        archivoClaves,
      }),
    ).rejects.toThrow("mismo correo");
    await expect(
      aprovisionarCuentas({
        correos: { coordinador: "sin-arroba" },
        archivoClaves,
      }),
    ).rejects.toThrow("no es válido");
    await expect(
      aprovisionarCuentas({ correos: {}, archivoClaves }),
    ).rejects.toThrow("ningún rol");
    expect(correosDeEntorno({}, [])).toEqual({});
  });
});
