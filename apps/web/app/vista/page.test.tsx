import { afterAll, beforeAll, expect, test } from "bun:test";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import contratos from "@/public/datos/sismo/contratos.json";
import reproduccion from "@/public/datos/sismo/reproduccion.json";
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
    expect(html).toContain(
      `Totales del corte completo · ${contratos.length} contratos`,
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

test("cada alerta del expediente aparece una vez con su ruta de control", async () => {
  const expediente = reproduccion.contratos.find((c) => c.alertas.length);
  if (!expediente) throw new Error("El corte no tiene alertas");
  const html = renderToStaticMarkup(
    await Vista({ searchParams: Promise.resolve({ q: expediente.id }) }),
  );
  expect(html.match(/Qué se puede hacer/g)?.length).toBe(
    expediente.alertas.length,
  );
  expect(html).toContain("En la simulación");
  expect(html).toContain("Preparar solicitud");
});
