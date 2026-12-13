import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const RAIZ = join(import.meta.dir, "..", "..");

const DOCUMENTOS = ["docs/INDICE-AGENTES.md", "README.md"] as const;

const PREFIJOS_REPO = [
  "apps/",
  "packages/",
  "scripts/",
  "docs/",
  "video/",
  "MEMORY/",
  ".github/",
  ".githooks/",
];

const EXTENSIONES_ARCHIVO = new Set([
  "ts",
  "tsx",
  "js",
  "mjs",
  "json",
  "md",
  "sql",
  "yml",
  "yaml",
  "toml",
  "css",
  "html",
  "sh",
  "example",
]);

const IGNORADOS = new Set([".env.local"]);

/**
 * Extracts backticked tokens from Markdown outside fenced code blocks
 * that refer to repository file or directory paths.
 */
export function extraerRutasDeRepo(markdown: string): string[] {
  const sinBloques = markdown.replace(/```[\s\S]*?```/g, "");
  const rutas = new Set<string>();

  for (const match of sinBloques.matchAll(/`([^`\n]+)`/g)) {
    const bruto = match[1].trim();
    if (!bruto || /\s/.test(bruto)) continue;
    if (
      bruto.startsWith("/") ||
      bruto.startsWith("-") ||
      bruto.startsWith("$") ||
      bruto.startsWith("http://") ||
      bruto.startsWith("https://") ||
      bruto.includes("*") ||
      bruto.includes("://")
    ) {
      continue;
    }

    const limpio = bruto
      .replace(/#.*$/, "")
      .replace(/:\d+(?:-\d+)?$/, "")
      .replace(/\/+$/, "");

    if (!limpio || IGNORADOS.has(limpio)) continue;

    const empiezaConPrefijo = PREFIJOS_REPO.some(
      (prefijo) =>
        limpio.startsWith(prefijo) || limpio === prefijo.slice(0, -1),
    );
    const extension = limpio.includes(".")
      ? limpio.slice(limpio.lastIndexOf(".") + 1).toLowerCase()
      : "";
    const tieneExtensionArchivo = EXTENSIONES_ARCHIVO.has(extension);

    if (empiezaConPrefijo || tieneExtensionArchivo) {
      rutas.add(limpio);
    }
  }

  return [...rutas];
}

describe("integridad de rutas en documentación", () => {
  for (const documento of DOCUMENTOS) {
    test(`todas las rutas entre comillas invertidas en ${documento} existen`, () => {
      const contenido = readFileSync(join(RAIZ, documento), "utf8");
      const rutas = extraerRutasDeRepo(contenido);
      expect(rutas.length).toBeGreaterThan(0);

      const faltantes = rutas.filter((ruta) => !existsSync(join(RAIZ, ruta)));
      expect(
        faltantes,
        `${documento} cita rutas inexistentes: ${faltantes.join(", ")}`,
      ).toEqual([]);
    });
  }
});
