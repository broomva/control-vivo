import { describe, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  ARCHIVO_LIBRO_MAYOR,
  DIRECTORIO_PUBLICO_DEFECTO,
  DIRECTORIO_STAGING_DEFECTO,
  escribirEnStaging,
  guardarIdentidadesAnonimizadas,
  verificarLibroMayorPublicacion,
} from "./publicar";

const SCRIPTS_DATOS_DIR = import.meta.dir;
const CLI_PUBLICAR = join(SCRIPTS_DATOS_DIR, "publicar.ts");
const REPO_RAIZ = resolve(SCRIPTS_DATOS_DIR, "../..");

function instantaneaBytes(dir: string): Record<string, Buffer> {
  const mapa: Record<string, Buffer> = {};
  for (const nombre of readdirSync(dir).sort()) {
    mapa[nombre] = readFileSync(join(dir, nombre));
  }
  return mapa;
}

function ejecutarCli(stagingDir: string, publicDir: string) {
  return spawnSync("bun", [CLI_PUBLICAR], {
    encoding: "utf8",
    env: {
      ...process.env,
      CONTROL_VIVO_STAGING_DIR: stagingDir,
      CONTROL_VIVO_PUBLIC_DIR: publicDir,
    },
  });
}

function prepararEntornoPrueba() {
  const raiz = mkdtempSync(join(tmpdir(), "control-vivo-pub-"));
  const publicDir = join(raiz, "public");
  const stagingDir = join(raiz, "staging");
  const contratosOrig = join(DIRECTORIO_PUBLICO_DEFECTO, "contratos.json");
  const pagosOrig = join(DIRECTORIO_PUBLICO_DEFECTO, "pagos.json");

  return {
    raiz,
    publicDir,
    stagingDir,
    async inicializar(
      identidades: Array<{
        nombresNormalizados: string[];
        documentos: string[];
      }>,
    ) {
      mkdirSync(publicDir, { recursive: true });
      copyFileSync(contratosOrig, join(publicDir, "contratos.json"));
      copyFileSync(pagosOrig, join(publicDir, "pagos.json"));
      const contratosBytes = readFileSync(join(publicDir, "contratos.json"));
      await guardarIdentidadesAnonimizadas(
        identidades,
        contratosBytes,
        "2026-12-12",
        { stagingDir, publicDir },
      );
    },
    limpiar() {
      rmSync(raiz, { recursive: true, force: true });
    },
  };
}

describe("compuerta única de publicación (scripts/datos/publicar.ts)", () => {
  test("staging por defecto queda fuera del repositorio y se crea con permisos 0700", async () => {
    expect(resolve(DIRECTORIO_STAGING_DEFECTO).startsWith(REPO_RAIZ)).toBe(
      false,
    );
    const env = prepararEntornoPrueba();
    try {
      await env.inicializar([
        { nombresNormalizados: ["ELENA PERMISOS SINTETICA"], documentos: [] },
      ]);
      const modoStaging = statSync(env.stagingDir).mode & 0o777;
      expect(modoStaging).toBe(0o700);
      const modoManifiesto =
        statSync(join(env.stagingDir, ".identidades-anonimizadas.json")).mode &
        0o777;
      expect(modoManifiesto).toBe(0o600);
    } finally {
      env.limpiar();
    }
  });

  test("CLI real rechaza nombre en valor, nombre en clave JSON, documento en clave, documento como número JSON y documento punteado sin filtrar datos en stderr/stdout", async () => {
    const env = prepararEntornoPrueba();
    const nombreOculto = "ELENA ANONIMIZADA SINTETICA";
    const documentoOculto = "12345678";
    const documentoPunteado = "12.345.678";
    try {
      await env.inicializar([
        {
          nombresNormalizados: [nombreOculto],
          documentos: [documentoOculto],
        },
      ]);
      const antes = instantaneaBytes(env.publicDir);

      const casos: Array<{
        titulo: string;
        contenido: string;
        tipoEsperado: "nombre" | "documento";
      }> = [
        {
          titulo: "nombre en valor de cadena",
          contenido: JSON.stringify({
            registros: [{ observacion: `Pago a ${nombreOculto}` }],
          }),
          tipoEsperado: "nombre",
        },
        {
          titulo: "nombre como clave JSON",
          contenido: JSON.stringify({
            [nombreOculto]: { filas: 1 },
          }),
          tipoEsperado: "nombre",
        },
        {
          titulo: "documento como clave JSON",
          contenido: JSON.stringify({
            [documentoOculto]: { filas: 1 },
          }),
          tipoEsperado: "documento",
        },
        {
          titulo: "documento como número JSON",
          contenido: `{"registros":[{"doc":${documentoOculto}}]}`,
          tipoEsperado: "documento",
        },
        {
          titulo: "documento punteado",
          contenido: JSON.stringify({
            registros: [{ referencia: `CC ${documentoPunteado}` }],
          }),
          tipoEsperado: "documento",
        },
      ];

      for (const caso of casos) {
        await escribirEnStaging("pagos.json", caso.contenido, {
          stagingDir: env.stagingDir,
          publicDir: env.publicDir,
        });
        const res = ejecutarCli(env.stagingDir, env.publicDir);
        expect(res.status, caso.titulo).not.toBe(0);
        expect(res.stderr, caso.titulo).toContain(
          `pagos.json (${caso.tipoEsperado}: 1)`,
        );
        expect(res.stderr, caso.titulo).not.toContain(nombreOculto);
        expect(res.stdout, caso.titulo).not.toContain(nombreOculto);
        expect(res.stderr, caso.titulo).not.toContain(documentoOculto);
        expect(res.stdout, caso.titulo).not.toContain(documentoOculto);
        expect(res.stderr, caso.titulo).not.toContain(documentoPunteado);
        expect(res.stdout, caso.titulo).not.toContain(documentoPunteado);
        expect(instantaneaBytes(env.publicDir), caso.titulo).toEqual(antes);
      }

      // Un número más largo que contiene los dígitos NO dispara falso positivo (anclado)
      const pagosNumeroLargo = JSON.stringify({
        registros: [{ valorCop: "9123456780" }],
      });
      await escribirEnStaging("pagos.json", pagosNumeroLargo, {
        stagingDir: env.stagingDir,
        publicDir: env.publicDir,
      });
      const resAnclado = ejecutarCli(env.stagingDir, env.publicDir);
      expect(resAnclado.status).toBe(0);
      expect(readFileSync(join(env.publicDir, "pagos.json"), "utf8")).toBe(
        pagosNumeroLargo,
      );
      expect(readdirSync(join(env.stagingDir, "salida"))).toEqual([]);
      verificarLibroMayorPublicacion(env.publicDir);
    } finally {
      env.limpiar();
    }
  });

  test("CLI real rechaza un nombre anonimizado en el nombre de archivo y un archivo desconocido (nuevo.json) sin imprimir nombres desconocidos", async () => {
    const env = prepararEntornoPrueba();
    const nombreOculto = "MATEO DESCONOCIDO SINTETICO";
    try {
      await env.inicializar([
        { nombresNormalizados: [nombreOculto], documentos: [] },
      ]);
      const antes = instantaneaBytes(env.publicDir);

      // 1) Nombre anonimizado en el propio nombre del archivo
      const archivoConNombre = `${nombreOculto}.json`;
      await escribirEnStaging(archivoConNombre, JSON.stringify({ ok: true }), {
        stagingDir: env.stagingDir,
        publicDir: env.publicDir,
      });
      const resArchivo = ejecutarCli(env.stagingDir, env.publicDir);
      expect(resArchivo.status).not.toBe(0);
      expect(resArchivo.stderr).toMatch(/archivo#\d+ \(nombre: 1\)/);
      expect(resArchivo.stderr).not.toContain(nombreOculto);
      expect(resArchivo.stdout).not.toContain(nombreOculto);
      expect(existsSync(join(env.publicDir, archivoConNombre))).toBe(false);
      expect(instantaneaBytes(env.publicDir)).toEqual(antes);
      unlinkSync(join(env.stagingDir, "salida", archivoConNombre));

      // 2) Archivo desconocido (nuevo.json) en staging con nombre en el contenido
      await escribirEnStaging(
        "nuevo.json",
        JSON.stringify({ detalle: `Archivo nuevo con ${nombreOculto}` }),
        { stagingDir: env.stagingDir, publicDir: env.publicDir },
      );
      const resNuevo = ejecutarCli(env.stagingDir, env.publicDir);
      expect(resNuevo.status).not.toBe(0);
      expect(resNuevo.stderr).toMatch(/archivo#\d+ \(nombre: 1\)/);
      expect(resNuevo.stderr).not.toContain("nuevo.json");
      expect(resNuevo.stderr).not.toContain(nombreOculto);
      expect(resNuevo.stdout).not.toContain(nombreOculto);
      expect(existsSync(join(env.publicDir, "nuevo.json"))).toBe(false);
      expect(instantaneaBytes(env.publicDir)).toEqual(antes);
    } finally {
      env.limpiar();
    }
  });

  test("dos cortes: un archivo auxiliar publicado en el corte anterior que conserva un proveedor recién anonimizado bloquea la publicación", async () => {
    const env = prepararEntornoPrueba();
    const nombreRecienAnonimizado = "PROVEEDOR RECIEN ANONIMIZADO SAS";
    try {
      // Corte 1: pagos.json ya publicado tenía al proveedor cuando aún no estaba anonimizado.
      await env.inicializar([
        { nombresNormalizados: ["OTRO ANONIMO SINTETICO"], documentos: [] },
      ]);
      writeFileSync(
        join(env.publicDir, "pagos.json"),
        JSON.stringify({
          registros: [{ proveedor: nombreRecienAnonimizado }],
        }),
      );
      const antes = instantaneaBytes(env.publicDir);

      // Corte 2: el conjunto anonimizado crece e incluye a nombreRecienAnonimizado;
      // staging solo trae meta.json (no reescribe pagos.json).
      await guardarIdentidadesAnonimizadas(
        [
          { nombresNormalizados: ["OTRO ANONIMO SINTETICO"], documentos: [] },
          {
            nombresNormalizados: [nombreRecienAnonimizado],
            documentos: [],
          },
        ],
        readFileSync(join(env.publicDir, "contratos.json")),
        "2026-12-12",
        { stagingDir: env.stagingDir, publicDir: env.publicDir },
      );
      await escribirEnStaging(
        "meta.json",
        JSON.stringify({ corteDatos: "2026-12-12" }),
        { stagingDir: env.stagingDir, publicDir: env.publicDir },
      );

      const res = ejecutarCli(env.stagingDir, env.publicDir);
      expect(res.status).not.toBe(0);
      expect(res.stderr).toContain("pagos.json (nombre: 1)");
      expect(res.stderr).not.toContain(nombreRecienAnonimizado);
      expect(res.stdout).not.toContain(nombreRecienAnonimizado);
      expect(instantaneaBytes(env.publicDir)).toEqual(antes);
    } finally {
      env.limpiar();
    }
  });

  test("SIGKILL entre construcción del candidato e intercambio deja intacto el directorio público", async () => {
    const env = prepararEntornoPrueba();
    const marcador = join(env.raiz, "pre-intercambio.listo");
    try {
      await env.inicializar([
        { nombresNormalizados: ["ELENA KILL SINTETICA"], documentos: [] },
      ]);
      const antes = instantaneaBytes(env.publicDir);

      await escribirEnStaging(
        "pagos.json",
        JSON.stringify({ total: { filas: 0, contratos: 0 } }),
        { stagingDir: env.stagingDir, publicDir: env.publicDir },
      );

      const hijo = spawn("bun", [CLI_PUBLICAR], {
        stdio: ["pipe", "pipe", "pipe"],
        env: {
          ...process.env,
          CONTROL_VIVO_STAGING_DIR: env.stagingDir,
          CONTROL_VIVO_PUBLIC_DIR: env.publicDir,
          CONTROL_VIVO_ESPERAR_PRE_INTERCAMBIO: marcador,
        },
      });

      const limite = Date.now() + 10_000;
      while (!existsSync(marcador) && Date.now() < limite) {
        await Bun.sleep(10);
      }
      expect(existsSync(marcador)).toBe(true);

      hijo.kill("SIGKILL");
      await new Promise<void>((resolveExit) => {
        hijo.once("exit", () => resolveExit());
      });

      expect(instantaneaBytes(env.publicDir)).toEqual(antes);
    } finally {
      env.limpiar();
    }
  });

  test("libro mayor SHA-256: el directorio público publicado coincide exactamente y cualquier escritura directa sin compuerta falla", async () => {
    // 1) Verificación real en CI del directorio público comprometido en el repositorio
    const libroReal = verificarLibroMayorPublicacion(
      DIRECTORIO_PUBLICO_DEFECTO,
    );
    expect(Object.keys(libroReal.archivos).length).toBe(18);
    expect(libroReal.archivos[ARCHIVO_LIBRO_MAYOR]).toBeUndefined();

    // 2) En una copia temporal, una escritura directa sobre pagos.json o un archivo extra hace fallar el libro mayor
    const env = prepararEntornoPrueba();
    try {
      await env.inicializar([
        { nombresNormalizados: ["ELENA LIBRO SINTETICA"], documentos: [] },
      ]);
      await escribirEnStaging(
        "pagos.json",
        JSON.stringify({ total: { filas: 0, contratos: 0 } }),
        { stagingDir: env.stagingDir, publicDir: env.publicDir },
      );
      const resOk = ejecutarCli(env.stagingDir, env.publicDir);
      expect(resOk.status).toBe(0);
      verificarLibroMayorPublicacion(env.publicDir);

      // Escritura directa modificando un byte de pagos.json -> falla
      writeFileSync(
        join(env.publicDir, "pagos.json"),
        JSON.stringify({ total: { filas: 1, contratos: 1 } }),
      );
      expect(() => verificarLibroMayorPublicacion(env.publicDir)).toThrow(
        /Hash SHA-256 distinto del libro mayor en pagos\.json/,
      );

      // Restaurar pagos.json y agregar un archivo directo fuera del libro mayor -> falla
      const resOk2 = ejecutarCli(env.stagingDir, env.publicDir);
      expect(resOk2.status).toBe(0);
      writeFileSync(join(env.publicDir, "clandestino.json"), "{}");
      expect(() => verificarLibroMayorPublicacion(env.publicDir)).toThrow(
        /fuera del libro mayor/,
      );
    } finally {
      env.limpiar();
    }
  });
});
