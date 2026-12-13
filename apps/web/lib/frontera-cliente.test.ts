import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

// Un módulo de servidor (sin "use client") que importa un VALOR que no es un
// componente desde un módulo "use client" recibe una referencia de cliente, no
// el valor: `MOTIVOS_REPRODUCCION.get is not a function` tumbó /mesa/alertas.
// Las pruebas unitarias no lo ven porque no aplican la frontera RSC; esta sí.

const WEB = resolve(import.meta.dir, "..");
const RAICES = ["app", "components", "lib"];
const EXTENSIONES = [".ts", ".tsx", "/index.ts", "/index.tsx"];

function archivos(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) return archivos(ruta);
    return /\.tsx?$/.test(nombre) && !/\.test\.tsx?$/.test(nombre)
      ? [ruta]
      : [];
  });
}

function esCliente(fuente: string): boolean {
  return /^\s*(?:\/\/[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*["']use client["']/.test(
    fuente,
  );
}

function resolverImport(desde: string, especificador: string): string | null {
  let base: string;
  if (especificador.startsWith("@/")) base = join(WEB, especificador.slice(2));
  else if (especificador.startsWith("."))
    base = resolve(dirname(desde), especificador);
  else return null;
  if (/\.tsx?$/.test(base) && existsSync(base)) return base;
  for (const ext of EXTENSIONES) if (existsSync(base + ext)) return base + ext;
  return null;
}

export function violacionesFronteraCliente(rutas: string[]): string[] {
  const violaciones: string[] = [];
  const importes = /import\s+(type\s+)?\{([^}]*)\}\s+from\s+["']([^"']+)["']/g;
  for (const ruta of rutas) {
    const fuente = readFileSync(ruta, "utf8");
    if (esCliente(fuente)) continue;
    for (const [, soloTipos, nombres, especificador] of fuente.matchAll(
      importes,
    )) {
      if (soloTipos) continue;
      const destino = resolverImport(ruta, especificador);
      if (!destino || !esCliente(readFileSync(destino, "utf8"))) continue;
      for (const crudo of nombres.split(",")) {
        const nombre =
          crudo
            .trim()
            .split(/\s+as\s+/)[0]
            ?.trim() ?? "";
        if (!nombre || nombre.startsWith("type ")) continue;
        // Componentes (PascalCase) cruzan la frontera; constantes y funciones no.
        if (/^[A-Z][a-z0-9]/.test(nombre)) continue;
        violaciones.push(
          `${relative(WEB, ruta)} importa ${nombre} de ${especificador}`,
        );
      }
    }
  }
  return violaciones;
}

describe("frontera servidor/cliente", () => {
  test("ningún módulo de servidor importa valores no componentes de un módulo 'use client'", () => {
    const rutas = RAICES.flatMap((r) => archivos(join(WEB, r)));
    expect(rutas.length).toBeGreaterThan(20);
    expect(violacionesFronteraCliente(rutas)).toEqual([]);
  });
});
