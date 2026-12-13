import { afterAll, beforeAll, expect, test } from "bun:test";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import contratos from "@/public/datos/sismo/contratos.json";
import Vista from "./page";

const cwd = process.cwd();
beforeAll(() => process.chdir(resolve(import.meta.dir, "../..")));
afterAll(() => process.chdir(cwd));

const calima = contratos.filter((c) =>
  [c.proveedor.nombre, c.entidad.nombre, c.entidad.municipio, c.id].some(
    (texto) =>
      texto
        ?.normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toUpperCase()
        .includes("CALIMA"),
  ),
);

for (const q of ["", "CALIMA", ["CALIMA", "PEREIRA"]]) {
  test(`/vista inicializa el buscador y la lista con q=${JSON.stringify(q)}`, async () => {
    const html = renderToStaticMarkup(
      await Vista({
        searchParams: Promise.resolve({ q }),
      }),
    );
    const esperados = q ? calima : contratos;
    expect(calima.length).toBeGreaterThan(0);
    expect(calima.length).toBeLessThan(contratos.length);
    expect(html.match(/<input[^>]+value="([^"]*)"/)?.[1]).toBe(
      q ? "CALIMA" : "",
    );
    expect(html.match(/<h2[^>]*>(\d+) contratos?</)?.[1]).toBe(
      String(esperados.length),
    );
    expect(
      Array.from(html.matchAll(/>([^<>]+) en SECOP ↗<\/a>/g), (m) => m[1]),
    ).toEqual(esperados.slice(0, 20).map((c) => c.id));
  });
}

test("el tablero ciudadano ordena las preguntas sin enlazar a operaciones privadas", async () => {
  const html = renderToStaticMarkup(await Vista());
  const ids = [
    "dinero",
    "territorio",
    "actores",
    "revision",
    "motor",
    "expedientes",
  ];
  let anterior = -1;
  for (const id of ids) {
    expect(html).toContain(`href="#${id}"`);
    const posicion = html.indexOf(`id="${id}"`);
    expect(posicion).toBeGreaterThan(anterior);
    anterior = posicion;
  }
  expect(html).toContain("Seguir el dinero");
  expect(html).toContain("Sin evaluar");
  expect(html).toContain("Tope simulado");
  expect(html).not.toContain("AYUDA_NO_ALIMENTARIA");
  expect(html).not.toContain('href="/mesa');
  expect(html).not.toContain("SIN_MAPEO");
  expect(html).not.toContain("Ver mi fondo");
});
