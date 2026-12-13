import { describe, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  ARCHIVO_IDENTIDADES,
  ARCHIVO_LIBRO_MAYOR,
  DIRECTORIO_PUBLICO_DEFECTO,
  DIRECTORIO_STAGING_DEFECTO,
  escribirEnStaging,
  esStagingFueraDeRaiz,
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

function ejecutarCli(
  stagingDir: string,
  publicDir: string,
  extraEnv?: Record<string, string>,
) {
  return spawnSync("bun", [CLI_PUBLICAR], {
    encoding: "utf8",
    env: {
      ...process.env,
      CONTROL_VIVO_STAGING_DIR: stagingDir,
      CONTROL_VIVO_PUBLIC_DIR: publicDir,
      ...(extraEnv ?? {}),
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
    async inicializar() {
      mkdirSync(publicDir, { recursive: true });
      copyFileSync(contratosOrig, join(publicDir, "contratos.json"));
      copyFileSync(pagosOrig, join(publicDir, "pagos.json"));
      await escribirEnStaging("contratos.json", readFileSync(contratosOrig), {
        publicDir,
        stagingDir,
      });
    },
    limpiar() {
      rmSync(raiz, { recursive: true, force: true });
    },
  };
}

describe("publicador y libro mayor SHA-256 (scripts/datos/publicar.ts)", () => {
  test("guarda de staging (realpath + path.relative): rechaza ..state, review-state y symlink entrante; acepta .., ../x y symlink saliente", async () => {
    expect(esStagingFueraDeRaiz(DIRECTORIO_STAGING_DEFECTO, REPO_RAIZ)).toBe(
      true,
    );
    const raiz = mkdtempSync(join(tmpdir(), "control-vivo-guarda-"));
    try {
      const repo = join(raiz, "repo");
      const afuera = join(raiz, "afuera");
      mkdirSync(repo, { recursive: true });
      mkdirSync(afuera, { recursive: true });

      const enlaceEntrante = join(afuera, "hacia-repo");
      symlinkSync(repo, enlaceEntrante);
      const enlaceSaliente = join(repo, "hacia-afuera");
      symlinkSync(afuera, enlaceSaliente);

      const filas: Array<{ nombre: string; ruta: string; fuera: boolean }> = [
        { nombre: "..state", ruta: join(repo, "..state"), fuera: false },
        { nombre: "..", ruta: join(repo, ".."), fuera: true },
        { nombre: "../x", ruta: join(repo, "..", "x"), fuera: true },
        {
          nombre: "review-state",
          ruta: join(repo, "review-state"),
          fuera: false,
        },
        {
          nombre: "symlink pointing in",
          ruta: join(enlaceEntrante, "sub"),
          fuera: false,
        },
        {
          nombre: "symlink pointing out",
          ruta: join(enlaceSaliente, "sub"),
          fuera: true,
        },
      ];

      for (const fila of filas) {
        expect(esStagingFueraDeRaiz(fila.ruta, repo), fila.nombre).toBe(
          fila.fuera,
        );
      }

      // Verificar vía CLI real que `..state` dentro del checkout se rechaza con ERR_STAGING_EN_REPO
      const pubDir = join(afuera, "pub");
      mkdirSync(pubDir, { recursive: true });
      const resDotDotState = ejecutarCli(join(repo, "..state"), pubDir, {
        CONTROL_VIVO_REPO_ROOT: repo,
      });
      expect(resDotDotState.status).not.toBe(0);
      expect(resDotDotState.stderr.trim()).toBe("ERR_STAGING_EN_REPO");
      expect(existsSync(join(repo, "..state"))).toBe(false);

      // Verificar permisos 0700 en staging externo
      const env = prepararEntornoPrueba();
      try {
        await env.inicializar();
        expect(statSync(env.stagingDir).mode & 0o777).toBe(0o700);
        expect(existsSync(join(env.stagingDir, ARCHIVO_IDENTIDADES))).toBe(
          false,
        );
      } finally {
        env.limpiar();
      }
    } finally {
      rmSync(raiz, { recursive: true, force: true });
    }
  });

  test("ignore de despliegue (.vercelignore y .gitignore) excluyen manifiestos heredados en .staging-sismo/ y ..state/, y el publicador rehúsa correr si existe uno en el checkout", async () => {
    const raiz = mkdtempSync(join(tmpdir(), "control-vivo-ignore-"));
    try {
      const checkout = join(raiz, "checkout");
      const staging = join(raiz, "staging");
      const pubDir = join(raiz, "public");
      mkdirSync(join(checkout, ".staging-sismo"), { recursive: true });
      mkdirSync(join(checkout, "..state"), { recursive: true });
      mkdirSync(pubDir, { recursive: true });

      const rutasManifiesto = [
        ".staging-sismo/.identidades-anonimizadas.json",
        "..state/.identidades-anonimizadas.json",
      ];
      for (const rel of rutasManifiesto) {
        writeFileSync(join(checkout, rel), '{"identidades":[]}');
      }
      writeFileSync(join(checkout, "archivo-normal.txt"), "ok\n");

      // Comprobar selección de archivos con las reglas reales de .vercelignore y .gitignore
      const vercelIgnore = readFileSync(
        join(REPO_RAIZ, ".vercelignore"),
        "utf8",
      );
      const gitIgnore = readFileSync(join(REPO_RAIZ, ".gitignore"), "utf8");

      for (const [etiqueta, contenidoIgnore] of [
        [".vercelignore", vercelIgnore],
        [".gitignore", gitIgnore],
      ] as const) {
        const repoPrueba = join(raiz, `git-${etiqueta.slice(1)}`);
        mkdirSync(join(repoPrueba, ".staging-sismo"), { recursive: true });
        mkdirSync(join(repoPrueba, "..state"), { recursive: true });
        writeFileSync(join(repoPrueba, ".gitignore"), contenidoIgnore);
        for (const rel of rutasManifiesto) {
          writeFileSync(join(repoPrueba, rel), '{"identidades":[]}');
        }
        writeFileSync(join(repoPrueba, "archivo-normal.txt"), "ok\n");

        const init = spawnSync("git", ["init", "-q"], { cwd: repoPrueba });
        expect(init.status).toBe(0);
        const ls = spawnSync(
          "git",
          ["ls-files", "--others", "--exclude-standard"],
          { cwd: repoPrueba, encoding: "utf8" },
        );
        expect(ls.status).toBe(0);
        const seleccionados = ls.stdout.trim().split("\n").filter(Boolean);
        expect(seleccionados, etiqueta).toContain("archivo-normal.txt");
        for (const rel of rutasManifiesto) {
          expect(
            seleccionados,
            `${etiqueta} no debe seleccionar ${rel}`,
          ).not.toContain(rel);
        }
      }

      // El CLI real rehúsa correr y nombra la corrección si existe un manifiesto dentro del checkout
      copyFileSync(
        join(DIRECTORIO_PUBLICO_DEFECTO, "contratos.json"),
        join(pubDir, "contratos.json"),
      );

      await escribirEnStaging("meta.json", '{"corteDatos":"2026-12-12"}', {
        stagingDir: staging,
        publicDir: pubDir,
        repoRoot: checkout,
      });

      const res = ejecutarCli(staging, pubDir, {
        CONTROL_VIVO_REPO_ROOT: checkout,
      });
      expect(res.status).not.toBe(0);
      expect(res.stderr.trim()).toContain("ERR_MANIFIESTO_EN_REPO:");
      expect(res.stderr.trim()).toContain(
        "elimine .identidades-anonimizadas.json",
      );
    } finally {
      rmSync(raiz, { recursive: true, force: true });
    }
  });

  test("actualización interrumpida en tres fases (SIGKILL tras fase i, tras primera copia y tras última copia): cero nombres viejos y libro mayor siempre en rojo", async () => {
    const nombreViejo = "PROVEEDOR VIEJO SINTETICO SAS";
    const fases = [
      "tras_borrado",
      "tras_primera_copia",
      "tras_ultima_copia",
    ] as const;

    for (const fase of fases) {
      const env = prepararEntornoPrueba();
      const marcador = join(env.raiz, `marcador-${fase}`);
      try {
        // Corte anterior: proveedores.json nombra a nombreViejo; contratos.json es archivo #1 (idéntico en ambos cortes)
        await env.inicializar();
        await escribirEnStaging(
          "proveedores.json",
          JSON.stringify([{ nit: "900000010", nombre: nombreViejo }]),
          { stagingDir: env.stagingDir, publicDir: env.publicDir },
        );
        expect(ejecutarCli(env.stagingDir, env.publicDir).status).toBe(0);
        verificarLibroMayorPublicacion(env.publicDir);
        expect(
          readFileSync(join(env.publicDir, "proveedores.json"), "utf8"),
        ).toContain(nombreViejo);

        // Corte nuevo: nombreViejo sale de proveedores.json; contratos.json sigue idéntico (primera copia)

        await escribirEnStaging("proveedores.json", JSON.stringify([]), {
          stagingDir: env.stagingDir,
          publicDir: env.publicDir,
        });

        const hijo = spawn("bun", [CLI_PUBLICAR], {
          stdio: ["pipe", "pipe", "pipe"],
          env: {
            ...process.env,
            CONTROL_VIVO_STAGING_DIR: env.stagingDir,
            CONTROL_VIVO_PUBLIC_DIR: env.publicDir,
            CONTROL_VIVO_PAUSA_FASE: fase,
            CONTROL_VIVO_MARCADOR_FASE: marcador,
          },
        });

        const limite = Date.now() + 10_000;
        while (!existsSync(marcador) && Date.now() < limite) {
          await Bun.sleep(10);
        }
        expect(existsSync(marcador), fase).toBe(true);

        hijo.kill("SIGKILL");
        await new Promise<void>((resolveExit) => {
          hijo.once("exit", () => resolveExit());
        });

        // 1) Ningún archivo en el directorio público contiene el nombre sintético viejo
        const archivosPublicos = readdirSync(env.publicDir).sort();
        for (const nombre of archivosPublicos) {
          expect(nombre.startsWith("."), fase).toBe(false);
          const contenido = readFileSync(join(env.publicDir, nombre), "utf8");
          expect(contenido, `${fase}:${nombre}`).not.toContain(nombreViejo);
        }

        // 2) El libro mayor falla en rojo en las tres interrupciones (incluida la primera copia byte-idéntica)
        expect(
          () => verificarLibroMayorPublicacion(env.publicDir),
          fase,
        ).toThrow(/^ERR_LIBRO_AUSENTE$/);
      } finally {
        env.limpiar();
      }
    }
  });

  test("en los puntos de pausa tras un borrado y tras una copia completada, cada archivo en disco coincide con uno de los dos cortes y el libro mayor falla", async () => {
    const sha = (buf: Buffer | string) =>
      createHash("sha256").update(buf).digest("hex");
    const fases = ["durante_borrado", "tras_primera_copia"] as const;

    for (const fase of fases) {
      const env = prepararEntornoPrueba();
      const marcador = join(env.raiz, `prop-${fase}`);
      try {
        // Corte anterior comprometido (2 archivos propios: contratos.json y pagos.json)
        await env.inicializar();
        const pagosPrevio = JSON.stringify({
          total: { filas: 1, contratos: 1 },
        });
        await escribirEnStaging("pagos.json", pagosPrevio, {
          stagingDir: env.stagingDir,
          publicDir: env.publicDir,
        });
        expect(ejecutarCli(env.stagingDir, env.publicDir).status).toBe(0);

        const hashesPrevios: Record<string, string> = {};
        for (const f of readdirSync(env.publicDir)) {
          if (f === ARCHIVO_LIBRO_MAYOR) continue;
          hashesPrevios[f] = sha(readFileSync(join(env.publicDir, f)));
        }

        // Corte nuevo: contratos.json queda byte-idéntico y pagos.json cambia
        const pagosNuevo = JSON.stringify({
          total: { filas: 2, contratos: 2 },
        });
        await escribirEnStaging("pagos.json", pagosNuevo, {
          stagingDir: env.stagingDir,
          publicDir: env.publicDir,
        });
        const hashesNuevos: Record<string, string> = {
          ...hashesPrevios,
          "pagos.json": sha(pagosNuevo),
        };

        const hijo = spawn("bun", [CLI_PUBLICAR], {
          stdio: ["pipe", "pipe", "pipe"],
          env: {
            ...process.env,
            CONTROL_VIVO_STAGING_DIR: env.stagingDir,
            CONTROL_VIVO_PUBLIC_DIR: env.publicDir,
            CONTROL_VIVO_PAUSA_FASE: fase,
            CONTROL_VIVO_MARCADOR_FASE: marcador,
          },
        });

        const limite = Date.now() + 10_000;
        while (!existsSync(marcador) && Date.now() < limite) {
          await Bun.sleep(10);
        }
        expect(existsSync(marcador), fase).toBe(true);

        hijo.kill("SIGKILL");
        await new Promise<void>((resolveExit) => {
          hijo.once("exit", () => resolveExit());
        });

        // En estos puntos de pausa, cada archivo restante en el directorio público coincide con el corte anterior o con el nuevo
        for (const f of readdirSync(env.publicDir)) {
          if (f === ARCHIVO_LIBRO_MAYOR) continue;
          const actual = sha(readFileSync(join(env.publicDir, f)));
          const permitidos = new Set([hashesPrevios[f], hashesNuevos[f]]);
          expect(permitidos.has(actual), `${fase}:${f}`).toBe(true);
        }

        // El libro mayor fue eliminado antes del bucle de borrado y escrito al final -> siempre ausente y en rojo
        expect(existsSync(join(env.publicDir, ARCHIVO_LIBRO_MAYOR)), fase).toBe(
          false,
        );
        expect(
          () => verificarLibroMayorPublicacion(env.publicDir),
          fase,
        ).toThrow(/^ERR_LIBRO_AUSENTE$/);
      } finally {
        env.limpiar();
      }
    }
  });

  test("CLI real rechaza enlace simbólico roto con nombre en su filename  sin filtrar el nombre ni mensajes del sistema de archivos", async () => {
    const env = prepararEntornoPrueba();
    const nombreOculto = "MATEO ENLACE SINTETICO";
    try {
      await env.inicializar();
      const antes = instantaneaBytes(env.publicDir);
      const salidaDir = join(env.stagingDir, "salida");
      mkdirSync(salidaDir, { recursive: true });

      const rutaSymlink = join(salidaDir, `${nombreOculto}.json`);
      symlinkSync("/destino/inexistente/prueba", rutaSymlink);
      const resSym = ejecutarCli(env.stagingDir, env.publicDir);
      expect(resSym.status).not.toBe(0);
      expect(resSym.stderr.trim()).toBe("ERR_ENTRADA_STAGING:#1");
      expect(resSym.stderr).not.toContain(nombreOculto);
      expect(resSym.stdout).not.toContain(nombreOculto);
      expect(resSym.stderr).not.toContain("ENOENT");
      expect(resSym.stderr).not.toContain("/");
      expect(instantaneaBytes(env.publicDir)).toEqual(antes);
      unlinkSync(rutaSymlink);
    } finally {
      env.limpiar();
    }
  });

  test("libro mayor SHA-256: el corte comprometido coincide y cualquier escritura directa falla", async () => {
    // 1) Verificación real en CI del directorio público comprometido en el repositorio
    const libroReal = verificarLibroMayorPublicacion(
      DIRECTORIO_PUBLICO_DEFECTO,
    );
    expect(Object.keys(libroReal.archivos).length).toBe(19);
    expect(libroReal.archivos["reglas.json"]).toBeDefined();
    expect(libroReal.archivos[ARCHIVO_LIBRO_MAYOR]).toBeUndefined();

    const env = prepararEntornoPrueba();
    try {
      await env.inicializar();
      await escribirEnStaging(
        "pagos.json",
        JSON.stringify({ total: { filas: 0, contratos: 0 } }),
        { stagingDir: env.stagingDir, publicDir: env.publicDir },
      );
      expect(ejecutarCli(env.stagingDir, env.publicDir).status).toBe(0);
      verificarLibroMayorPublicacion(env.publicDir);

      writeFileSync(
        join(env.publicDir, "pagos.json"),
        JSON.stringify({ total: { filas: 1, contratos: 1 } }),
      );
      expect(() => verificarLibroMayorPublicacion(env.publicDir)).toThrow(
        /^ERR_LIBRO_HASH:#\d+$/,
      );

      expect(ejecutarCli(env.stagingDir, env.publicDir).status).toBe(0);
      writeFileSync(join(env.publicDir, "clandestino.json"), "{}");
      expect(() => verificarLibroMayorPublicacion(env.publicDir)).toThrow(
        /^ERR_LIBRO_EXTRA:1$/,
      );
    } finally {
      env.limpiar();
    }
  });
});
