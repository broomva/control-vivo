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
import {
  basesSemanales,
  fuenteCorte,
  nombresPublicos,
  sedes,
  senalesProveedores,
} from "./corte";
import { Ejecucion } from "./ejecucion";
import { Estado } from "./estado";
import { Participantes } from "./participantes";
import { recorrido } from "./recorrido";
import { Geografia } from "./territorio";

async function leerCorte() {
  const datos = await instantanea((archivo) =>
    readFile(
      join(import.meta.dir, "../../public/datos/sismo", `${archivo}.json`),
      "utf8",
    ),
  );
  if (!datos) throw new Error("Falta el corte público");
  return datos;
}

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
  const datos = await leerCorte();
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
  expect(textos("#cupo-simulado .mv-grande")[0]).toContain("Tope simulado");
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

test("el recorrido conserva las sedes, los importes y las señales únicas por proveedor", async () => {
  const datos = await leerCorte();
  const bases = basesSemanales(datos);
  expect(bases.at(-1)?.valor).toBe(datos.meta.totales.valorCop);
  expect(bases[0].valor).toBe(datos.semanas[0].valorCop);
  expect(basesSemanales({ ...datos, semanas: datos.semanas.slice(1) })).toEqual(
    [],
  );
  const limpio = nombresPublicos(datos);
  const lugares = sedes(limpio);
  expect(lugares.length).toBe(datos.meta.totales.municipios);
  expect(lugares.reduce((a, s) => a + BigInt(s.valorCop), 0n)).toBe(
    BigInt(datos.meta.totales.valorCop),
  );
  const { cantidad, grupos } = senalesProveedores(limpio);
  const marcados = limpio.proveedores.filter((p) => p.senales.length);
  expect(cantidad).toBe(marcados.length);
  for (const [codigo, n] of grupos) {
    expect(n).toBe(
      marcados.filter((p) => p.senales.some((s) => s.codigo === codigo)).length,
    );
  }
  const primero = marcados[0];
  const repetido = {
    ...primero,
    senales: [primero.senales[0], primero.senales[0]],
  };
  expect(
    senalesProveedores({ ...datos, proveedores: [repetido] }).grupos.get(
      primero.senales[0].codigo,
    ),
  ).toBe(1);
  expect(
    fuenteCorte({
      ...datos,
      contratos: [
        ...datos.contratos,
        { ...datos.contratos[0], plataforma: "secop_i" },
      ],
    }),
  ).toContain("SECOP I y II");
});

test("sin fecha ni fuente censal, los ejes y el pie mantienen una lectura completa", async () => {
  const datos = await leerCorte();
  const html = renderToStaticMarkup(
    <>
      <Estado
        datos={{ ...datos, meta: { ...datos.meta, filtro: "" } }}
        fuente="SECOP"
      />
      <Geografia sedes={sedes(datos)} fuente="SECOP" ampliado={false} publico />
    </>,
  );
  expect(html).toContain("Pobreza y contratación");
  expect(html).not.toContain("· undefined");
  expect(html).not.toContain("Sismo ·");
});

test("el registro mercantil abierto y las sanciones de SECOP I tienen rótulos distintos", async () => {
  const datos = await leerCorte();
  const senales = ["SIN_REGISTRO_ABIERTO", "SANCION_PREVIA"].map((codigo) => ({
    codigo,
    detalle: codigo,
  }));
  const html = renderToStaticMarkup(
    await Control({
      datos: { ...datos, proveedores: [{ ...datos.proveedores[0], senales }] },
      fuente: "SECOP",
    }),
  );
  expect(html).toContain("Sin coincidencia en el registro mercantil abierto");
  expect(html).toContain("Sanción previa registrada en SECOP I");
  expect(html).not.toContain("Otra señal publicada");
});

test("sin sedes, el índice omite el enlace al panel de territorio", async () => {
  const datos = { ...(await leerCorte()), territorio: [] };
  const html = renderToStaticMarkup(await recorrido({ datos, grafo: null }));
  expect(html).toContain('href="#actores"');
  expect(html).not.toContain('id="territorio"');
  expect(html).not.toContain('href="#territorio"');
});

test("el cupo depende de las bases semanales aunque falte la reproducción", async () => {
  const datos = { ...(await leerCorte()), reproduccion: undefined };
  for (const conFondo of [undefined, false, true]) {
    const html = renderToStaticMarkup(
      await Control({ datos, fuente: "SECOP", conFondo }),
    );
    expect(html.includes("¿Cómo cambia el cupo?")).toBe(!conFondo);
    expect(html.includes("No hay una reproducción verificada")).toBeTrue();
  }
});
