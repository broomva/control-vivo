import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ACCIONES } from "@control-vivo/ontology";
import { renderToStaticMarkup } from "react-dom/server";
import { WHATSAPP } from "@/components/landing/relato";
import { formatearCop } from "@/lib/formato";
import meta from "@/public/datos/sismo/meta.json";
import Entrega from "./page";

const APP_DIR = resolve(import.meta.dir, "..");
const REPO_DIR = resolve(import.meta.dir, "../../../..");
const ENLACES_MD = join(REPO_DIR, "docs/entrega/enlaces.md");

const EXTENSIONES_Y_DOMINIOS = new Set([
  "ts",
  "tsx",
  "css",
  "md",
  "json",
  "com",
  "app",
  "me",
  "gov",
  "co",
  "vercel",
]);

const NO_SON_ACCIONES = new Set(["sesion.usuario", "usuario.rol"]);

function existeRutaEnApp(pathname: string): boolean {
  const limpio = pathname.replace(/\/+$/, "");
  const carpeta = limpio === "" ? APP_DIR : join(APP_DIR, limpio.slice(1));
  return (
    existsSync(join(carpeta, "page.tsx")) ||
    existsSync(join(carpeta, "route.ts"))
  );
}

function extraerSeccion(html: string, id: string): string {
  const match = html.match(
    new RegExp(`<section id="${id}"[^>]*>[\\s\\S]*?<\\/section>`),
  );
  expect(match).not.toBeNull();
  return match?.[0] ?? "";
}

function extraerActionIds(texto: string): string[] {
  const sinUrls = texto
    .replace(/https?:\/\/[^\s)"<>]+/g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/[a-z0-9_./-]+\.(?:ts|tsx|css|md|json)\b/g, " ");
  const encontrados = new Set<string>();
  for (const match of sinUrls.matchAll(
    /(?<![a-z0-9_/-])([a-z][a-z0-9_]*\.[a-z][a-z0-9_]*)(?![a-z0-9_])/g,
  )) {
    const token = match[1];
    const [prefijo, sufijo] = token.split(".");
    if (
      EXTENSIONES_Y_DOMINIOS.has(sufijo) ||
      EXTENSIONES_Y_DOMINIOS.has(prefijo) ||
      NO_SON_ACCIONES.has(token)
    ) {
      continue;
    }
    encontrados.add(token);
  }
  return [...encontrados].sort();
}

test("/entrega renderiza cifras del meta.json comprometido, enlaces en vivo y recorrido sin prometer escrituras con solo lectura", () => {
  const html = renderToStaticMarkup(<Entrega />);

  expect(html).toContain("Entrega / Guía del jurado");
  expect(html).toContain("Impacto público");
  expect(html).toContain("30 %");
  expect(html).toContain("Solución técnica");
  expect(html).toContain("25 %");
  expect(html).toContain("Innovación");
  expect(html).toContain("20 %");
  expect(html).toContain("Viabilidad");
  expect(html).toContain("15 %");
  expect(html).toContain("Pitch");
  expect(html).toContain("10 %");

  // Cifras contra el meta.json comprometido en el repositorio.
  expect(html).toContain(meta.corteDatos);
  expect(html).toContain(`${meta.totales.contratos} contratos`);
  expect(html).toContain(`${meta.totales.municipios} municipios`);
  expect(html).toContain(
    `${meta.totales.proveedoresJuridicos} proveedores jurídicos`,
  );
  expect(html).toContain(formatearCop(meta.totales.valorCop));
  expect(html).toContain(formatearCop(meta.totales.facturadoCop));
  expect(html).toContain(formatearCop(meta.totales.pagadoCop));

  // Cuenta de solo lectura, cuentas por rol separadas, umbral de bloqueo y retenidoCop.
  expect(html).toContain("solo lectura");
  expect(html).toContain("entregada por separado");
  expect(html).toContain("cuentas separadas por rol");
  expect(html).toContain(
    "superar el umbral de bloqueo de un artículo comparable",
  );
  expect(html).toContain("retenidoCop");
  expect(html).toContain("la cadena de eventos");
  expect(html).not.toContain("la cadena encadenada");
  expect(html).toContain("30 s sugeridos");
  expect(html).toContain("5 min sugeridos");
  expect(html).toContain("Seis pasos del recorrido");

  expect(html).toContain("/vista");
  expect(html).toContain("/atlas");
  expect(html).toContain("/entrar");
  expect(html).toContain("/mesa");
  expect(html).toContain("/mesa/acciones");
  expect(html).toContain("/mesa/alertas");
  expect(html).toContain("/mesa/atlas");
  expect(html).toContain("/mesa/espina");
  expect(html).toContain("/api/publico/ocds");
  expect(html).toContain("https://github.com/broomva/control-vivo");
  expect(html).toContain("Canal público del agente");
  expect(html.replace(/<[^>]+>/g, "")).not.toContain("wa.me");
  expect(WHATSAPP).not.toBeNull();
  expect(html).toContain(`href="${WHATSAPP}"`);

  expect(html).toContain("levanta la alerta");
  expect(html).toContain("entidad competente");
  expect(html).not.toContain("bloqueos de facturación");
  expect(html).not.toContain("Sin recibido el pago se bloquea");

  // Sin guiones largos ni semilargos (em/en dashes).
  expect(html).not.toMatch(/[\u2013\u2014]/);
});

test("WhatsApp y Google figura en vivo en #enlaces y los tres pendientes viven dentro de #en-curso", () => {
  const html = renderToStaticMarkup(<Entrega />);
  const seccionEnlaces = extraerSeccion(html, "enlaces");
  const seccionEnCurso = extraerSeccion(html, "en-curso");

  expect(seccionEnlaces).toContain("Ingreso ciudadano (WhatsApp y Google)");
  const listaEnCurso =
    seccionEnCurso.match(/<ul class="ev-curso-grid">[\s\S]*?<\/ul>/)?.[0] ?? "";
  expect(listaEnCurso).not.toBe("");
  expect(listaEnCurso).not.toContain("WhatsApp");
  expect(listaEnCurso).not.toContain("Google");

  const items = Array.from(
    listaEnCurso.matchAll(/<h3>([^<]+)<\/h3>/g),
    (m) => m[1],
  );
  expect(items).toEqual([
    "Panel «Agente siempre activo» en la Mesa",
    "Verificaciones de Croma invocadas por el agente",
    "Facturas reales de SECOP II a través del motor",
  ]);
  for (const pendiente of items) {
    expect(seccionEnlaces).not.toContain(pendiente);
  }
});

test("cada actionId nombrado en /entrega y en docs/entrega/enlaces.md existe en el registro de la ontología", () => {
  const idsValidos = new Set(ACCIONES.map((accion) => accion.id));
  const textoPagina = renderToStaticMarkup(<Entrega />).replace(
    /<[^>]+>/g,
    " ",
  );
  const textoMarkdown = readFileSync(ENLACES_MD, "utf8");

  const idsPagina = extraerActionIds(textoPagina);
  const idsMarkdown = extraerActionIds(textoMarkdown);

  expect(idsPagina.length).toBeGreaterThan(0);
  expect(idsMarkdown.length).toBeGreaterThan(0);

  const invalidos = [...new Set([...idsPagina, ...idsMarkdown])].filter(
    (id) => !idsValidos.has(id),
  );
  expect(invalidos).toEqual([]);
});

test("cada href interno de /entrega corresponde a una ruta real en apps/web/app", () => {
  const html = renderToStaticMarkup(<Entrega />);
  const internos = Array.from(
    html.matchAll(/href="(\/[^"]*)"/g),
    (match) => match[1],
  );

  expect(internos.length).toBeGreaterThan(0);

  const rutasUnicas = new Set(
    internos.map((href) => href.split(/[?#]/)[0] || "/"),
  );

  for (const ruta of rutasUnicas) {
    expect(existeRutaEnApp(ruta)).toBe(true);
  }
});
