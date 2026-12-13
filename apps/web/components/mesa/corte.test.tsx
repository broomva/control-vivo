import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { instantanea } from "@/lib/atlas/instantanea";
import competencia from "@/public/datos/sismo/competencia.json";
import inversion from "@/public/datos/sismo/inversion.json";
import proveedores from "@/public/datos/sismo/proveedores.json";
import informe from "@/public/datos/sismo/reproduccion.json";
import { Control } from "./control";
import { Ejecucion } from "./ejecucion";
import { Participantes } from "./participantes";

function cuota(filas: { valorCop: string }[]) {
  const montos = filas
    .map((f) => BigInt(f.valorCop))
    .sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));
  const suma = (xs: bigint[]) => xs.reduce((a, b) => a + b, 0n);
  const total = suma(montos);
  const bps = (suma(montos.slice(0, 15)) * 10000n + total / 2n) / total;
  return `${String(Number(bps) / 100).replace(".", ",")} %`;
}

test("los indicadores publicados de concentración, cobertura, ofertas y BPIN coinciden con el corte", async () => {
  const datos = await instantanea((archivo) =>
    readFile(
      join(import.meta.dir, "../../public/datos/sismo", `${archivo}.json`),
      "utf8",
    ),
  );
  if (!datos) throw new Error("Falta el corte público");
  const props = { datos, fuente: datos.meta.corteDatos };
  const html = renderToStaticMarkup(
    <>
      <Participantes {...props} />
      {await Control(props)}
      <Ejecucion {...props} />
    </>,
  );
  function textos(selector: string) {
    const valores: string[] = [];
    new HTMLRewriter()
      .on(selector, {
        element() {
          valores.push("");
        },
        text(t) {
          valores[valores.length - 1] += t.text;
        },
      })
      .transform(html);
    return valores;
  }
  const evaluados = informe.contratos.filter(
    (c) => c.decision !== "no_evaluado",
  ).length;
  const ofertas = competencia.procesos.flatMap((p) =>
    p.ofertasRecibidas === null ? [] : [p.ofertasRecibidas],
  );
  const ceros = competencia.procesos.filter((p) => p.ofertasRecibidas === 0);
  const directas = ceros.filter(
    (p) => p.modalidad === "Contratación directa",
  ).length;
  const especiales = ceros.filter(
    (p) => p.modalidad === "Contratación régimen especial",
  ).length;
  expect({
    proveedores: textos("#proveedores .mv-grande")[0],
    entidades: textos("#entidades .mv-grande")[0],
    cobertura: textos("#control > p")[0].match(/\d+ de \d+/)?.[0],
    histograma: textos("#competencia .mv-ofertas b").map(Number),
    proyectos: textos("#inversion .mv-grande")[0],
  }).toEqual({
    proveedores: cuota(proveedores),
    entidades: cuota(informe.porEntidad),
    cobertura: `${evaluados} de ${datos.contratos.length}`,
    histograma: Array.from(
      { length: Math.max(...ofertas) + 1 },
      (_, n) => ofertas.filter((v) => v === n).length,
    ),
    proyectos: `${new Set(inversion.proyectos.map((p) => p.bpin)).size} proyectos BPIN`,
  });
  expect(textos("#competencia > p")[0]).toContain(
    `${ceros.length} procesos con cero ofertas registradas, ${directas} son de contratación directa y ${especiales} de régimen especial`,
  );
});
