import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const WEB_DIR = join(import.meta.dir, "..");

const EXCLUIDOS = [
  /^app\/entrar\//,
  /^app\/mesa\/page\.tsx$/,
  /^app\/vista\//,
  /^components\/mesa\//,
  /^components\/vista\//,
  /^components\/atlas\//,
  /^components\/landing\//,
  /\.test\.tsx?$/,
];

const RUTAS_INTERNAS_VALIDAS = new Set([
  "/",
  "/atlas",
  "/entrar",
  "/mesa",
  "/mesa/acciones",
  "/mesa/alertas",
  "/mesa/atlas",
  "/mesa/espina",
  "/vista",
]);

function listarTsxPermitidos(dir: string): string[] {
  const resultado: string[] = [];
  for (const entrada of readdirSync(dir)) {
    const completo = join(dir, entrada);
    const info = statSync(completo);
    if (info.isDirectory()) {
      resultado.push(...listarTsxPermitidos(completo));
    } else if (entrada.endsWith(".tsx")) {
      const rel = relative(WEB_DIR, completo).replaceAll("\\", "/");
      if (!EXCLUIDOS.some((re) => re.test(rel))) {
        resultado.push(completo);
      }
    }
  }
  return resultado;
}

describe("higiene de enlaces e imágenes en archivos permitidos", () => {
  const archivos = [
    ...listarTsxPermitidos(join(WEB_DIR, "app")),
    ...listarTsxPermitidos(join(WEB_DIR, "components")),
  ];

  test("todo enlace con target=_blank declara rel con noopener y noreferrer", () => {
    let revisados = 0;
    for (const archivo of archivos) {
      const relRuta = relative(WEB_DIR, archivo);
      const contenido = readFileSync(archivo, "utf8");
      const etiquetas = contenido.match(/<a\b[^>]*>/g) ?? [];
      for (const etiqueta of etiquetas) {
        if (!/target=["']_blank["']/.test(etiqueta)) continue;
        revisados += 1;
        const relAttr = etiqueta.match(/rel=["']([^"']+)["']/)?.[1] ?? "";
        const tokens = new Set(relAttr.split(/\s+/).filter(Boolean));
        expect(
          tokens.has("noopener") && tokens.has("noreferrer"),
          `${relRuta}: falta rel="noopener noreferrer" en ${etiqueta}`,
        ).toBe(true);
      }
    }
    expect(revisados).toBeGreaterThanOrEqual(2);
  });

  test("los enlaces internos estáticos apuntan a rutas existentes", () => {
    for (const archivo of archivos) {
      const relRuta = relative(WEB_DIR, archivo);
      const contenido = readFileSync(archivo, "utf8");
      const coincidencias = contenido.matchAll(/href=["'](\/[^"'?#]*)["']/g);
      for (const [, ruta] of coincidencias) {
        expect(
          RUTAS_INTERNAS_VALIDAS.has(ruta),
          `${relRuta}: enlace interno sin ruta conocida (${ruta})`,
        ).toBe(true);
      }
    }
  });

  test("ninguna etiqueta <img> omite el atributo alt", () => {
    for (const archivo of archivos) {
      const relRuta = relative(WEB_DIR, archivo);
      const contenido = readFileSync(archivo, "utf8");
      const imagenes = contenido.match(/<img\b[^>]*>/g) ?? [];
      for (const imagen of imagenes) {
        expect(
          /\balt=/.test(imagen),
          `${relRuta}: falta alt en ${imagen}`,
        ).toBe(true);
      }
    }
  });
});
