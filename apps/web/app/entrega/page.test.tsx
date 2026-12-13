import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { WHATSAPP } from "@/components/landing/relato";
import Entrega from "./page";

const APP_DIR = resolve(import.meta.dir, "..");

function existeRutaEnApp(pathname: string): boolean {
  const limpio = pathname.replace(/\/+$/, "");
  const carpeta = limpio === "" ? APP_DIR : join(APP_DIR, limpio.slice(1));
  return (
    existsSync(join(carpeta, "page.tsx")) ||
    existsSync(join(carpeta, "route.ts"))
  );
}

test("/entrega renderiza todos los enlaces, el recorrido guiado y los elementos en curso", () => {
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

  expect(html).toContain("entregada por separado");
  expect(html).toContain("/vista");
  expect(html).toContain("/atlas");
  expect(html).toContain("/entrar");
  expect(html).toContain("/mesa");
  expect(html).toContain("/mesa/acciones");
  expect(html).toContain("/mesa/alertas");
  expect(html).toContain("/mesa/espina");
  expect(html).toContain("/api/publico/ocds");
  expect(html).toContain("https://github.com/broomva/control-vivo");
  expect(WHATSAPP).not.toBeNull();
  expect(html).toContain(`href="${WHATSAPP}"`);

  expect(html).toContain("Proveedor validado");
  expect(html).toContain("Rubro con tope");
  expect(html).toContain("Asignación respetando el cupo dinámico");
  expect(html).toContain("Factura");
  expect(html).toContain("Recibido y pago proporcional");
  expect(html).toContain("La alerta cuando no cuadra");

  expect(html).toContain("Inicio de sesión con WhatsApp y Google");
  expect(html).toContain("Panel «Agente siempre activo» en la Mesa");
  expect(html).toContain("Verificaciones de Croma invocadas por el agente");
  expect(html).toContain("Facturas reales de SECOP II a través del motor");

  // Sin guiones largos ni semilargos (em/en dashes).
  expect(html).not.toMatch(/[\u2013\u2014]/);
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
