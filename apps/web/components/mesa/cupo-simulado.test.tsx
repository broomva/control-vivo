import { afterAll, beforeAll, expect, test } from "bun:test";
import { resolve } from "node:path";
import { topeCop } from "@control-vivo/ontology";
import { renderToStaticMarkup } from "react-dom/server";
import { instantanea } from "@/lib/atlas/instantanea";
import { formatearCop } from "@/lib/formato";
import informe from "@/public/datos/sismo/reproduccion.json";
import { huellaRubros } from "../../../../scripts/datos/reproducir";
import { PERFIL } from "../../../../scripts/datos/rubros";
import { basesSemanales } from "./corte";
import { CupoSimulado, indiceActivo } from "./cupo-simulado";
import { rubrosSimulados as rubros } from "./perfil";

const cwd = process.cwd();
beforeAll(() => process.chdir(resolve(import.meta.dir, "../..")));
afterAll(() => process.chdir(cwd));

test("el perfil debe coincidir con la huella Git registrada en la reproducción", () => {
  expect(huellaRubros()).toBe(informe.rubrosHuella);
  expect(rubros.length).toBeGreaterThan(0);
  expect(rubros).toEqual(
    PERFIL.map(([, nombre, , , , bps]) => ({ nombre, bps })),
  );
});

test("cada rubro calcula su tope en pesos enteros desde la primera semana hasta la última", async () => {
  const datos = await instantanea();
  if (!datos) throw Error("Falta el corte");
  const bases = basesSemanales(datos);
  expect(bases.map((b) => b.semana)).toContain("2026-W33");
  expect(bases.map((b) => b.semana)).toContain("2026-W49");
  expect(rubros).toHaveLength(PERFIL.length);
  for (const rubro of rubros) {
    const html = renderToStaticMarkup(
      <CupoSimulado bases={bases} rubros={[rubro]} />,
    );
    for (const { semana, valor } of bases) {
      const tope = topeCop(BigInt(valor), rubro.bps);
      expect(html).toContain(`${semana} · ${formatearCop(String(tope))}`);
    }
    expect(html).toContain(
      formatearCop(
        String(topeCop(BigInt(informe.totales.valorCop), rubro.bps)),
      ),
    );
  }
});

test("sin semanas o sin porcentajes no se presenta un tope", () => {
  expect(
    renderToStaticMarkup(<CupoSimulado bases={[]} rubros={rubros} />),
  ).toBe("");
  expect(
    renderToStaticMarkup(
      <CupoSimulado bases={[{ semana: "2026-W33", valor: "1" }]} rubros={[]} />,
    ),
  ).toBe("");
});

test("la semana activa sigue dentro de la serie cuando se acorta o llega el primer corte", () => {
  const seleccion = indiceActivo(4, 5);
  expect(indiceActivo(seleccion, 2)).toBe(1);
  expect(indiceActivo(-1, 3)).toBe(0);
  expect(indiceActivo(1, 3)).toBe(1);
});
