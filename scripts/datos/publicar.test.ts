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
  symlinkSync,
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

describe("publicador y libro mayor SHA-256 (scripts/datos/publicar.ts)", () => {
  test("staging por defecto queda fuera del repositorio (0700) y se rechaza cualquier sobrescritura dentro del repositorio (léxica o por enlace simbólico)", async () => {
    expect(resolve(DIRECTORIO_STAGING_DEFECTO).startsWith(REPO_RAIZ)).toBe(
      false,
    );
    const env = prepararEntornoPrueba();
    try {
      await env.inicializar([
        { nombresNormalizados: ["ELENA PERMISOS SINTETICA"], documentos: [] },
      ]);
      expect(statSync(env.stagingDir).mode & 0o777).toBe(0o700);
      expect(
        statSync(join(env.stagingDir, ".identidades-anonimizadas.json")).mode &
          0o777,
      ).toBe(0o600);

      // 1) Sobrescritura léxica dentro del repositorio -> rechazada por el CLI
      const stagingEnRepo = join(REPO_RAIZ, ".staging-rechazado-prueba");
      const resLex = ejecutarCli(stagingEnRepo, env.publicDir);
      expect(resLex.status).not.toBe(0);
      expect(resLex.stderr.trim()).toBe("ERR_STAGING_EN_REPO");
      expect(existsSync(stagingEnRepo)).toBe(false);

      // 2) Sobrescritura mediante enlace simbólico externo que apunta al repositorio -> rechazada
      const enlaceHaciaRepo = join(env.raiz, "enlace-repo");
      symlinkSync(REPO_RAIZ, enlaceHaciaRepo);
      const stagingViaEnlace = join(enlaceHaciaRepo, ".staging-via-enlace");
      const resReal = ejecutarCli(stagingViaEnlace, env.publicDir);
      expect(resReal.status).not.toBe(0);
      expect(resReal.stderr.trim()).toBe("ERR_STAGING_EN_REPO");
      expect(existsSync(join(REPO_RAIZ, ".staging-via-enlace"))).toBe(false);
    } finally {
      env.limpiar();
    }
  });

  test("CLI real rechaza clave duplicada, ruta de entidad en sanciones.json, nombre en clave, documento en clave/número/punteado sin filtrar datos ni rutas", async () => {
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
        archivo: string;
        contenido: string;
        tipo: "nombre" | "documento";
      }> = [
        {
          titulo: "clave JSON duplicada (valor oculto seguido de null)",
          archivo: "pagos.json",
          contenido: `{"observacion":"${nombreOculto}","observacion":null}`,
          tipo: "nombre",
        },
        {
          titulo:
            "ruta $.proveedor.entidad.nombre en sanciones.json (sin excepciones)",
          archivo: "sanciones.json",
          contenido: JSON.stringify({
            proveedor: { entidad: { nombre: nombreOculto } },
          }),
          tipo: "nombre",
        },
        {
          titulo: "nombre como clave JSON",
          archivo: "pagos.json",
          contenido: JSON.stringify({ [nombreOculto]: { filas: 1 } }),
          tipo: "nombre",
        },
        {
          titulo: "documento como clave JSON",
          archivo: "pagos.json",
          contenido: JSON.stringify({ [documentoOculto]: { filas: 1 } }),
          tipo: "documento",
        },
        {
          titulo: "documento como número JSON",
          archivo: "pagos.json",
          contenido: `{"registros":[{"doc":${documentoOculto}}]}`,
          tipo: "documento",
        },
        {
          titulo: "documento punteado",
          archivo: "pagos.json",
          contenido: JSON.stringify({
            registros: [{ referencia: `CC ${documentoPunteado}` }],
          }),
          tipo: "documento",
        },
      ];

      for (const caso of casos) {
        await escribirEnStaging(caso.archivo, caso.contenido, {
          stagingDir: env.stagingDir,
          publicDir: env.publicDir,
        });
        const res = ejecutarCli(env.stagingDir, env.publicDir);
        expect(res.status, caso.titulo).not.toBe(0);
        expect(res.stderr.trim(), caso.titulo).toMatch(
          new RegExp(`^ERR_PRIVACIDAD_SALIDA:#\\d+:${caso.tipo}:1$`),
        );
        expect(res.stderr, caso.titulo).not.toContain(nombreOculto);
        expect(res.stdout, caso.titulo).not.toContain(nombreOculto);
        expect(res.stderr, caso.titulo).not.toContain(documentoOculto);
        expect(res.stdout, caso.titulo).not.toContain(documentoOculto);
        expect(res.stderr, caso.titulo).not.toContain("/");
        expect(instantaneaBytes(env.publicDir), caso.titulo).toEqual(antes);
        unlinkSync(join(env.stagingDir, "salida", caso.archivo));
      }

      // Un número más largo que contiene los dígitos NO dispara falso positivo (anclado)
      const pagosLargo = JSON.stringify({
        registros: [{ valorCop: "9123456780" }],
      });
      await escribirEnStaging("pagos.json", pagosLargo, {
        stagingDir: env.stagingDir,
        publicDir: env.publicDir,
      });
      const resOk = ejecutarCli(env.stagingDir, env.publicDir);
      expect(resOk.status).toBe(0);
      expect(resOk.stdout.trim()).toBe("OK_PUBLICACION:2");
      expect(readFileSync(join(env.publicDir, "pagos.json"), "utf8")).toBe(
        pagosLargo,
      );
      verificarLibroMayorPublicacion(env.publicDir);
    } finally {
      env.limpiar();
    }
  });

  test("CLI real rechaza enlace simbólico roto con nombre en su filename y archivo desconocido sin filtrar el nombre ni mensajes del sistema de archivos", async () => {
    const env = prepararEntornoPrueba();
    const nombreOculto = "MATEO ENLACE SINTETICO";
    try {
      await env.inicializar([
        { nombresNormalizados: [nombreOculto], documentos: [] },
      ]);
      const antes = instantaneaBytes(env.publicDir);
      const salidaDir = join(env.stagingDir, "salida");
      mkdirSync(salidaDir, { recursive: true });

      // 1) Enlace simbólico roto cuyo nombre de archivo contiene el nombre anonimizado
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

      // 2) Archivo desconocido (nuevo.json) con nombre en el contenido
      await escribirEnStaging(
        "nuevo.json",
        JSON.stringify({ detalle: `Archivo nuevo con ${nombreOculto}` }),
        { stagingDir: env.stagingDir, publicDir: env.publicDir },
      );
      const resNuevo = ejecutarCli(env.stagingDir, env.publicDir);
      expect(resNuevo.status).not.toBe(0);
      expect(resNuevo.stderr.trim()).toMatch(
        /^ERR_PRIVACIDAD_SALIDA:#\d+:nombre:1$/,
      );
      expect(resNuevo.stderr).not.toContain("nuevo.json");
      expect(resNuevo.stderr).not.toContain(nombreOculto);
      expect(existsSync(join(env.publicDir, "nuevo.json"))).toBe(false);
      expect(instantaneaBytes(env.publicDir)).toEqual(antes);
    } finally {
      env.limpiar();
    }
  });

  test("dos cortes: un archivo publicado anteriormente que conserva un proveedor recién anonimizado bloquea la publicación", async () => {
    const env = prepararEntornoPrueba();
    const nombreRecienAnonimizado = "PROVEEDOR RECIEN ANONIMIZADO SAS";
    try {
      await env.inicializar([
        { nombresNormalizados: ["OTRO ANONIMO SINTETICO"], documentos: [] },
      ]);
      writeFileSync(
        join(env.publicDir, "pagos.json"),
        JSON.stringify({ registros: [{ proveedor: nombreRecienAnonimizado }] }),
      );
      const antes = instantaneaBytes(env.publicDir);

      await guardarIdentidadesAnonimizadas(
        [
          { nombresNormalizados: ["OTRO ANONIMO SINTETICO"], documentos: [] },
          { nombresNormalizados: [nombreRecienAnonimizado], documentos: [] },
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
      expect(res.stderr.trim()).toMatch(
        /^ERR_PRIVACIDAD_SALIDA:#\d+:nombre:1$/,
      );
      expect(res.stderr).not.toContain(nombreRecienAnonimizado);
      expect(res.stdout).not.toContain(nombreRecienAnonimizado);
      expect(instantaneaBytes(env.publicDir)).toEqual(antes);
    } finally {
      env.limpiar();
    }
  });

  test("corrida interrumpida (SIGKILL tras copiar el primer archivo): no deja directorios temporales ni de respaldo junto al directorio público y el libro mayor falla en rojo", async () => {
    const env = prepararEntornoPrueba();
    const marcador = join(env.raiz, "tras-primera-copia.listo");
    try {
      await env.inicializar([
        { nombresNormalizados: ["ELENA KILL SINTETICA"], documentos: [] },
      ]);
      // Publicación inicial limpia con libro mayor válido
      await escribirEnStaging(
        "pagos.json",
        JSON.stringify({ total: { filas: 0, contratos: 0 } }),
        { stagingDir: env.stagingDir, publicDir: env.publicDir },
      );
      expect(ejecutarCli(env.stagingDir, env.publicDir).status).toBe(0);
      verificarLibroMayorPublicacion(env.publicDir);

      // Segunda publicación con 2 archivos: pagos.json modificado + meta.json; matar tras copiar el primero
      await escribirEnStaging(
        "meta.json",
        JSON.stringify({ corteDatos: "2026-12-12" }),
        { stagingDir: env.stagingDir, publicDir: env.publicDir },
      );
      await escribirEnStaging(
        "pagos.json",
        JSON.stringify({ total: { filas: 9, contratos: 3 } }),
        { stagingDir: env.stagingDir, publicDir: env.publicDir },
      );

      const padreAntes = readdirSync(env.raiz).sort();
      const hijo = spawn("bun", [CLI_PUBLICAR], {
        stdio: ["pipe", "pipe", "pipe"],
        env: {
          ...process.env,
          CONTROL_VIVO_STAGING_DIR: env.stagingDir,
          CONTROL_VIVO_PUBLIC_DIR: env.publicDir,
          CONTROL_VIVO_ESPERAR_TRAS_PRIMERA_COPIA: marcador,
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

      // Sin directorios temporales ni de respaldo junto al directorio público
      const padreDespues = readdirSync(env.raiz)
        .filter((f) => f !== "tras-primera-copia.listo")
        .sort();
      expect(padreDespues).toEqual(padreAntes);
      for (const entrada of readdirSync(env.publicDir)) {
        expect(entrada.startsWith(".")).toBe(false);
      }

      // El libro mayor falla en rojo porque el primer archivo cambió antes de escribir publicacion.json
      expect(() => verificarLibroMayorPublicacion(env.publicDir)).toThrow(
        /^ERR_LIBRO_(EXTRA|HASH)/,
      );
    } finally {
      env.limpiar();
    }
  });

  test("libro mayor SHA-256: el directorio público publicado coincide exactamente y cualquier escritura directa falla en rojo", async () => {
    const libroReal = verificarLibroMayorPublicacion(
      DIRECTORIO_PUBLICO_DEFECTO,
    );
    expect(Object.keys(libroReal.archivos).length).toBe(18);
    expect(libroReal.archivos[ARCHIVO_LIBRO_MAYOR]).toBeUndefined();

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
      expect(ejecutarCli(env.stagingDir, env.publicDir).status).toBe(0);
      verificarLibroMayorPublicacion(env.publicDir);

      // Escritura directa modificando pagos.json -> falla
      writeFileSync(
        join(env.publicDir, "pagos.json"),
        JSON.stringify({ total: { filas: 1, contratos: 1 } }),
      );
      expect(() => verificarLibroMayorPublicacion(env.publicDir)).toThrow(
        /^ERR_LIBRO_HASH:#\d+$/,
      );

      // Restaurar vía CLI y agregar un archivo extra fuera del libro mayor -> falla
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
