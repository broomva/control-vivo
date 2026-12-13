import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const APP_DIR = join(import.meta.dir, "..", "app");

const RUTAS_TITULO_ESTATICO = [
  "page.tsx",
  "not-found.tsx",
  "atlas/page.tsx",
  "constancia/[actorId]/seguimiento/page.tsx",
  "constancia/[actorId]/verificar/page.tsx",
  "mesa/layout.tsx",
  "mesa/acciones/page.tsx",
  "mesa/alertas/page.tsx",
  "mesa/atlas/page.tsx",
  "mesa/espina/page.tsx",
] as const;

const RUTAS_TITULO_DINAMICO = [
  "page.tsx",
  "constancia/[actorId]/page.tsx",
] as const;

function extraerTituloEstatico(archivoRelativo: string): string | null {
  const fuente = readFileSync(join(APP_DIR, archivoRelativo), "utf8");
  const coincidencia = fuente.match(
    /export (?:const metadata(?:\s*:\s*Metadata)?\s*=\s*\{|async function generateMetadata\(\))[\s\S]*?title:\s*(["'`])([\s\S]*?)\1/,
  );
  return coincidencia ? coincidencia[2].trim() : null;
}

describe("títulos de página en apps/web/app", () => {
  test("cada ruta administrada define un metadata.title propio y distinto", () => {
    const titulos = new Map<string, string>();

    for (const ruta of RUTAS_TITULO_ESTATICO) {
      const titulo = extraerTituloEstatico(ruta);
      expect(titulo, `falta metadata.title en ${ruta}`).toBeTruthy();
      expect(titulo).not.toBe("Control Vivo");
      expect(titulo).not.toMatch(/[—–]/);
      expect(
        titulos.has(titulo as string),
        `título duplicado "${titulo}" entre ${titulos.get(titulo as string)} y ${ruta}`,
      ).toBe(false);
      titulos.set(titulo as string, ruta);
    }
  });

  test("las rutas dinámicas exportan generateMetadata", () => {
    for (const ruta of RUTAS_TITULO_DINAMICO) {
      const fuente = readFileSync(join(APP_DIR, ruta), "utf8");
      expect(fuente).toContain("export async function generateMetadata");
    }
  });
});

test("la descripción y la vista previa de portada identifican la selección de SECOP II", async () => {
  const { generateMetadata } = await import("../app/page");
  const { instantanea } = await import("../lib/atlas/instantanea");
  const cwd = process.cwd();
  try {
    process.chdir(join(APP_DIR, ".."));
    const datos = await instantanea();
    if (!datos) throw new Error("Falta la instantánea del Atlas");
    const cantidad = datos.contratos.filter(
      (c) => c.plataforma !== "secop_i",
    ).length;
    const metadata = await generateMetadata();
    const alcance = `${cantidad} contratos que mencionan «sismo» o «terremoto» en SECOP`;
    expect(metadata.description).toBe(alcance);
    expect(metadata.openGraph?.description).toBe(alcance);
  } finally {
    process.chdir(cwd);
  }
});
