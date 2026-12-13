import { afterAll, beforeAll, expect, test } from "bun:test";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { huellaCorte, nombresPublicos } from "@/components/mesa/corte";
import { Contratos, integrarPagina } from "@/components/vista/contratos";
import { paginaContratos } from "@/components/vista/pagina";
import { buscarContratos } from "@/components/vista/secop";
import { instantanea } from "@/lib/atlas/instantanea";
import { formatearCop } from "@/lib/formato";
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

for (const q of ["", "   ", "CALIMA", " CALIMA ", ["CALIMA", "PEREIRA"]]) {
  test(`/vista inicializa el buscador y la lista con q=${JSON.stringify(q)}`, async () => {
    const html = renderToStaticMarkup(
      await Vista({
        searchParams: Promise.resolve({ q }),
      }),
    );
    const consulta = (Array.isArray(q) ? q[0] : q).trim();
    const esperados = consulta ? calima : contratos;
    expect(html).toContain(
      `Totales del corte completo · ${contratos.length} contratos`,
    );
    expect(html).toContain(
      "La búsqueda de «sismo» o «terremoto» en el texto puede incluir contratos ajenos a la emergencia.",
    );
    expect(html.indexOf('id="expedientes"') < html.indexOf('id="dinero"')).toBe(
      Boolean(consulta),
    );
    expect(calima.length).toBeGreaterThan(0);
    expect(calima.length).toBeLessThan(contratos.length);
    expect(html.match(/<input[^>]+value="([^"]*)"/)?.[1]).toBe(consulta);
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

test("la lista pagina en el servidor y conserva el orden, las facturas y la búsqueda", async () => {
  const datos = await instantanea();
  if (!datos) throw Error("Falta el corte");
  const primera = paginaContratos(datos, "", 0);
  expect(primera.total).toBe(contratos.length);
  expect(primera.filas.length).toBe(20);
  expect(primera.filas.some((c) => c.facturas?.length)).toBe(true);
  expect(
    paginaContratos(datos, "", 20, primera.huella).filas.map((c) => c.id),
  ).toEqual(contratos.slice(20, 40).map((c) => c.id));
  expect(
    paginaContratos(datos, "", contratos.length, primera.huella).filas,
  ).toEqual([]);
  expect(paginaContratos(datos, " cálima ", 0).filas.map((c) => c.id)).toEqual(
    calima.slice(0, 20).map((c) => c.id),
  );
  expect(JSON.stringify(primera)).not.toMatch(
    /"(nit|rubro|codigo|numero|documento)":/,
  );
});

test("si se inserta un contrato al inicio, mostrar más reinicia la lista sin duplicados", async () => {
  const corte = await instantanea();
  if (!corte) throw Error("Falta el corte");
  const nuevo = nombresPublicos(corte);
  const anterior = { ...nuevo, contratos: nuevo.contratos.slice(1) };
  const primera = paginaContratos(anterior, "", 0);
  const respuesta = await buscarContratos("", 20, primera.huella);
  if (!respuesta) throw Error("Falta la página del nuevo corte");
  const lista = integrarPagina(primera, respuesta, 20);
  expect(lista.reiniciada).toBe(true);
  expect(lista.total).toBe(nuevo.contratos.length);
  expect(lista.huella).not.toBe(primera.huella);
  expect(lista.filas.map((c) => c.id)).toEqual(
    nuevo.contratos.slice(0, 20).map((c) => c.id),
  );
  expect(
    renderToStaticMarkup(
      <Contratos primera={lista} inicial="" cargar={buscarContratos} />,
    ),
  ).toContain("Datos actualizados");
  const segunda = await buscarContratos("", 20, lista.huella);
  if (!segunda) throw Error("Falta la segunda página");
  const siguientes = integrarPagina(lista, segunda, 20);
  expect(siguientes.reiniciada).toBe(false);
  expect(siguientes.filas.map((c) => c.id)).toEqual(
    nuevo.contratos.slice(0, 40).map((c) => c.id),
  );
});

test("la lista distingue un cero reportado de un importe de compatibilidad", async () => {
  const datos = await instantanea();
  if (!datos) throw Error("Falta el corte");
  for (const factura of [true, false]) {
    const c = {
      ...datos.contratos[0],
      facturacionDisponible: factura,
      pagoDisponible: !factura,
      facturadoCop: "0",
      pagadoCop: "0",
    };
    const pagina = paginaContratos({ ...datos, contratos: [c] }, "", 0);
    expect(pagina.filas[0].facturado).toBe(factura ? "0" : null);
    expect(pagina.filas[0].pagado).toBe(factura ? null : "0");
    const html = renderToStaticMarkup(
      <Contratos primera={pagina} inicial="" cargar={async () => null} />,
    );
    const importes = Array.from(
      html.matchAll(/<dd[^>]*>([^<]*)<\/dd>/g),
      (m) => m[1],
    );
    expect(importes.slice(1)).toEqual(
      factura
        ? [formatearCop("0"), "Sin reporte"]
        : ["Sin reporte", formatearCop("0")],
    );
  }
});

test("un campo de entidad que solo contiene dígitos no se usa como nombre", async () => {
  const datos = await instantanea();
  if (!datos) throw Error("Falta el corte");
  const c = datos.contratos[0];
  const publico = nombresPublicos({
    ...datos,
    contratos: [{ ...c, entidad: { ...c.entidad, nombre: "0.0-0" } }],
    flujo: {
      ...datos.flujo,
      nodos: [{ ...datos.flujo.nodos[0], capa: "entidad", etiqueta: "0.0-0" }],
    },
  });
  expect(paginaContratos(publico, "", 0).filas[0].entidad).toBe(
    "Sin nombre publicado",
  );
  expect(publico.flujo.nodos[0].etiqueta).toBe("Sin nombre publicado");
});

import { cargarRuta } from "@/components/mesa/recorrido";

test("el desglose exige el mismo corte, total y contratos que el tablero", async () => {
  const corte = await instantanea();
  if (!corte) throw Error("Falta el corte");
  const datos = nombresPublicos(corte);
  expect((await cargarRuta(huellaCorte(datos)))?.total).toBe(
    datos.meta.totales.valorCop,
  );
  for (const otro of [
    { ...datos, meta: { ...datos.meta, corteDatos: "otro corte" } },
    {
      ...datos,
      meta: {
        ...datos.meta,
        totales: { ...datos.meta.totales, valorCop: "1" },
      },
    },
    { ...datos, contratos: datos.contratos.slice(1) },
  ])
    expect((await cargarRuta(huellaCorte(otro))) === null).toBe(true);
});
