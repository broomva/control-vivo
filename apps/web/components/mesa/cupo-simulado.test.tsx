import { afterAll, beforeAll, expect, test } from "bun:test";
import { resolve } from "node:path";
import { topeCop } from "@control-vivo/ontology";
import { renderToStaticMarkup } from "react-dom/server";
import { instantanea } from "@/lib/atlas/instantanea";
import { formatearCop } from "@/lib/formato";
import informe from "@/public/datos/sismo/reproduccion.json";
import { PERFIL } from "../../../../scripts/datos/rubros";
import { basesSemanales } from "./corte";
import { CupoSimulado } from "./cupo-simulado";
import { perfilVerificado } from "./perfil";

const cwd = process.cwd();
beforeAll(() => process.chdir(resolve(import.meta.dir, "../..")));
afterAll(() => process.chdir(cwd));

test("el perfil debe coincidir con la huella Git registrada en la reproducción", async () => {
  expect(await perfilVerificado(informe.rubrosHuella)).toEqual(
    PERFIL.map(([, nombre, , , , bps]) => ({ nombre, bps })),
  );
  expect(await perfilVerificado("otra huella")).toEqual([]);
});

test("cada rubro calcula su tope en pesos enteros desde la primera semana hasta la última", async () => {
  const datos = await instantanea();
  if (!datos) throw Error("Falta el corte");
  const bases = basesSemanales(datos);
  expect(bases.map((b) => b.semana)).toContain("2026-W33");
  expect(bases.map((b) => b.semana)).toContain("2026-W49");
  const rubros = await perfilVerificado(informe.rubrosHuella);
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

test("sin semanas o sin porcentajes no se presenta un tope", async () => {
  const rubros = await perfilVerificado(informe.rubrosHuella);
  expect(
    renderToStaticMarkup(<CupoSimulado bases={[]} rubros={rubros} />),
  ).toBe("");
  expect(
    renderToStaticMarkup(
      <CupoSimulado bases={[{ semana: "2026-W33", valor: "1" }]} rubros={[]} />,
    ),
  ).toBe("");
});
