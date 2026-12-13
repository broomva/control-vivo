import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DIRECTORIO_PUBLICO_DEFECTO,
  escribirEnStaging,
  guardarIdentidadesAnonimizadas,
  publicarDesdeStaging,
} from "./publicar";

const SCRIPTS_DATOS_DIR = import.meta.dir;
const CLI_PUBLICAR = join(SCRIPTS_DATOS_DIR, "publicar.ts");

function instantaneaBytes(dir: string): Record<string, Buffer> {
  const mapa: Record<string, Buffer> = {};
  for (const nombre of readdirSync(dir).sort()) {
    mapa[nombre] = readFileSync(join(dir, nombre));
  }
  return mapa;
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
      const { mkdirSync } = await import("node:fs");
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
  test("extremo a extremo (comando real): plantar nombre o documento anonimizado en pagos.json en staging falla antes de tocar el directorio público", async () => {
    const env = prepararEntornoPrueba();
    const nombreOculto = "ELENA ANONIMIZADA SINTETICA";
    const documentoOculto = "1088999777";
    try {
      await env.inicializar([
        {
          nombresNormalizados: [nombreOculto],
          documentos: [documentoOculto],
        },
      ]);
      const antes = instantaneaBytes(env.publicDir);

      // 1) Nombre plantado en pagos.json (escritor tardío) -> comando real debe fallar
      const pagos = JSON.parse(
        readFileSync(join(env.publicDir, "pagos.json"), "utf8"),
      ) as Record<string, unknown>;
      const pagosConNombre = {
        ...pagos,
        registros: [
          {
            id: "CO1.PCCNTR.9999999",
            observacion: `Pago vinculado a ${nombreOculto}`,
          },
        ],
      };
      await escribirEnStaging("pagos.json", JSON.stringify(pagosConNombre), {
        stagingDir: env.stagingDir,
        publicDir: env.publicDir,
      });

      const resNombre = spawnSync("bun", [CLI_PUBLICAR], {
        encoding: "utf8",
        env: {
          ...process.env,
          CONTROL_VIVO_STAGING_DIR: env.stagingDir,
          CONTROL_VIVO_PUBLIC_DIR: env.publicDir,
        },
      });
      expect(resNombre.status).not.toBe(0);
      expect(resNombre.stderr).toContain("pagos.json:registros[0].observacion");
      expect(resNombre.stderr).toContain("(nombre)");
      expect(resNombre.stderr).not.toContain(nombreOculto);
      expect(resNombre.stdout).not.toContain(nombreOculto);
      expect(instantaneaBytes(env.publicDir)).toEqual(antes);

      // 2) Documento plantado en pagos.json -> comando real debe fallar
      const pagosConDoc = {
        ...pagos,
        registros: [
          {
            id: "CO1.PCCNTR.9999999",
            referencia: `Doc ${documentoOculto}`,
          },
        ],
      };
      await escribirEnStaging("pagos.json", JSON.stringify(pagosConDoc), {
        stagingDir: env.stagingDir,
        publicDir: env.publicDir,
      });

      const resDoc = spawnSync("bun", [CLI_PUBLICAR], {
        encoding: "utf8",
        env: {
          ...process.env,
          CONTROL_VIVO_STAGING_DIR: env.stagingDir,
          CONTROL_VIVO_PUBLIC_DIR: env.publicDir,
        },
      });
      expect(resDoc.status).not.toBe(0);
      expect(resDoc.stderr).toContain("pagos.json:registros[0].referencia");
      expect(resDoc.stderr).toContain("(documento)");
      expect(resDoc.stderr).not.toContain(documentoOculto);
      expect(instantaneaBytes(env.publicDir)).toEqual(antes);

      // 3) Si falta el conjunto de identidades anonimizadas, rehúsa publicar
      const pagosLimpio = JSON.stringify({
        ...pagos,
        total: { filas: 0, contratos: 0 },
      });
      await escribirEnStaging("pagos.json", pagosLimpio, {
        stagingDir: env.stagingDir,
        publicDir: env.publicDir,
      });
      unlinkSync(join(env.stagingDir, ".identidades-anonimizadas.json"));
      const resSinManifiesto = spawnSync("bun", [CLI_PUBLICAR], {
        encoding: "utf8",
        env: {
          ...process.env,
          CONTROL_VIVO_STAGING_DIR: env.stagingDir,
          CONTROL_VIVO_PUBLIC_DIR: env.publicDir,
        },
      });
      expect(resSinManifiesto.status).not.toBe(0);
      expect(instantaneaBytes(env.publicDir)).toEqual(antes);

      // 4) Con manifiesto válido y archivo limpio, el comando real promueve y vacía staging
      await guardarIdentidadesAnonimizadas(
        [
          {
            nombresNormalizados: [nombreOculto],
            documentos: [documentoOculto],
          },
        ],
        readFileSync(join(env.publicDir, "contratos.json")),
        "2026-12-12",
        { stagingDir: env.stagingDir, publicDir: env.publicDir },
      );
      const resOk = spawnSync("bun", [CLI_PUBLICAR], {
        encoding: "utf8",
        env: {
          ...process.env,
          CONTROL_VIVO_STAGING_DIR: env.stagingDir,
          CONTROL_VIVO_PUBLIC_DIR: env.publicDir,
        },
      });
      expect(resOk.status).toBe(0);
      expect(readFileSync(join(env.publicDir, "pagos.json"), "utf8")).toBe(
        pagosLimpio,
      );
      expect(readdirSync(join(env.stagingDir, "salida"))).toEqual([]);
    } finally {
      env.limpiar();
    }
  });

  test("un archivo desconocido (nuevo.json) en staging es escaneado porque la compuerta lista el directorio", async () => {
    const env = prepararEntornoPrueba();
    const nombreOculto = "MATEO DESCONOCIDO SINTETICO";
    try {
      await env.inicializar([
        { nombresNormalizados: [nombreOculto], documentos: [] },
      ]);
      const antes = instantaneaBytes(env.publicDir);

      await escribirEnStaging(
        "nuevo.json",
        JSON.stringify({ detalle: `Archivo nuevo con ${nombreOculto}` }),
        { stagingDir: env.stagingDir, publicDir: env.publicDir },
      );

      let err: Error | null = null;
      try {
        await publicarDesdeStaging({
          stagingDir: env.stagingDir,
          publicDir: env.publicDir,
        });
      } catch (e) {
        err = e as Error;
      }
      expect(err).not.toBeNull();
      expect(err?.message).toContain("nuevo.json:detalle");
      expect(err?.message).not.toContain(nombreOculto);
      expect(existsSync(join(env.publicDir, "nuevo.json"))).toBe(false);
      expect(instantaneaBytes(env.publicDir)).toEqual(antes);
    } finally {
      env.limpiar();
    }
  });

  test("invariante ejecutable: ningún otro archivo de producción bajo scripts/datos/ escribe ni referencia el directorio público", () => {
    const archivos = readdirSync(SCRIPTS_DATOS_DIR)
      .filter(
        (f) =>
          f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "publicar.ts",
      )
      .sort();

    expect(archivos.length).toBeGreaterThan(0);

    const patronRutaPublica =
      /public\/datos\/sismo|["']public["']\s*,\s*["']datos["']\s*,\s*["']sismo["']/;
    const patronEscritura =
      /\b(?:Bun\.write|writeFile|writeFileSync|rename|renameSync|copyFile|copyFileSync)\s*\(/;

    const violaciones: string[] = [];
    for (const nombre of archivos) {
      const codigo = readFileSync(join(SCRIPTS_DATOS_DIR, nombre), "utf8");
      if (patronRutaPublica.test(codigo)) {
        violaciones.push(`${nombre}: referencia directa a public/datos/sismo`);
      }
      if (patronEscritura.test(codigo)) {
        violaciones.push(`${nombre}: llamada directa de escritura en disco`);
      }
    }

    expect(violaciones).toEqual([]);
  });
});
