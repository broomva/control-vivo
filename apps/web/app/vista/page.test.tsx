import { afterAll, beforeAll, expect, test } from "bun:test";
import { resolve } from "node:path";
import { esProveedorJuridicoVerificado } from "@control-vivo/ontology";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { huellaCorte, nombresPublicos } from "@/components/mesa/corte";
import { Alertas } from "@/components/vista/alertas";
import { Contratos, integrarPagina } from "@/components/vista/contratos";
import { paginaContratos } from "@/components/vista/pagina";
import { buscarContratos } from "@/components/vista/secop";
import { instantanea } from "@/lib/atlas/instantanea";
import { formatearCop } from "@/lib/formato";
import contratos from "@/public/datos/sismo/contratos.json";
import reproduccion from "@/public/datos/sismo/reproduccion.json";
import Vista from "./page";

const cwd = process.cwd();
beforeAll(() => process.chdir(resolve(import.meta.dir, "../..")));
afterAll(() => process.chdir(cwd));

const calima = contratos.filter((c) =>
  [
    esProveedorJuridicoVerificado(c.proveedor) ? c.proveedor.nombre : null,
    c.entidad.nombre,
    c.entidad.municipio,
    c.id,
  ].some((texto) =>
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
    "concentracion",
    "revision",
    "recorrido",
    "actores",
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
  expect(html).toContain("Contratado menos facturado");
  expect(html).toContain("Facturado menos pagado");
  expect(html).toContain("Proveedores jurídicos");
  expect(html).not.toContain("AYUDA_NO_ALIMENTARIA");
  expect(html).not.toContain('href="/mesa');
  expect(html).not.toContain("SIN_MAPEO");
  expect(html).not.toContain("Ver mi fondo");
});

test("la Vista muestra frecuencias del corte y distingue la ausencia de resultados", async () => {
  const datos = await instantanea();
  const motor = datos?.reproduccion;
  if (!motor?.facturacionSecop)
    throw Error("Falta la simulación de facturas y pagos");
  const html = renderToStaticMarkup(<Alertas datos={motor} />);
  expect(html).toContain(
    `${motor.facturacionSecop.alertas} alertas registradas`,
  );
  expect(html).toContain("Alertas de facturas y pagos por nivel");
  expect(html).toContain(motor.corteDatos);
  const sinDatos = renderToStaticMarkup(<Alertas datos={undefined} />);
  expect(sinDatos).toContain("aún no está disponible");
  expect(sinDatos).not.toContain("cero alertas");
});

test("el recorrido conserva el pago de un contrato y lo abre en su grafo", async () => {
  const c = contratos.find((fila) => BigInt(fila.pagadoCop ?? "0") > 0n);
  if (!c?.pagadoCop) throw Error("Falta un contrato con pago");
  const html = renderToStaticMarkup(
    await Vista({
      searchParams: Promise.resolve({ contrato: c.id }),
    }),
  );
  const recorrido = html.slice(
    html.indexOf('id="recorrido"'),
    html.indexOf('id="actores"'),
  );
  expect(recorrido).toContain("Fuente declarada");
  expect(recorrido).toContain("Rubro estimado");
  expect(recorrido).toContain(formatearCop(c.pagadoCop));
  expect(recorrido).toContain(
    `/vista?contrato=${c.id}&amp;relaciones=1#actores`,
  );
});

test("un contrato ausente del corte se anuncia y el grafo abre el contrato mostrado", async () => {
  const html = renderToStaticMarkup(
    await Vista({
      searchParams: Promise.resolve({ contrato: "CO1.NO-EXISTE.0" }),
    }),
  );
  const recorrido = html.slice(
    html.indexOf('id="recorrido"'),
    html.indexOf('id="actores"'),
  );
  expect(recorrido).toContain(
    "El contrato CO1.NO-EXISTE.0 no está en este corte.",
  );
  const mostrado = /Se\s+muestra el contrato ([^<\s]+)\.<\/output>/.exec(
    recorrido,
  )?.[1];
  if (!mostrado) throw Error("Falta el contrato mostrado");
  expect(recorrido).toContain(`/vista?contrato=${mostrado}&amp;relaciones=1`);
  expect(recorrido).not.toContain("contrato=CO1.NO-EXISTE.0");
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

test("la búsqueda pública reserva los nombres de personas naturales y el objeto en texto libre", async () => {
  const datos = await instantanea();
  if (!datos) throw Error("Falta el corte");
  const c = datos.contratos.find(
    (c) => c.proveedor.tipo === "natural" && c.proveedor.nombre && c.objeto,
  );
  if (!c?.proveedor.nombre) throw Error("Falta un contrato de persona natural");
  const corte = { ...datos, contratos: [c] };
  const pagina = paginaContratos(corte, c.id, 0);
  expect(pagina.filas[0].proveedor).toBeNull();
  expect(pagina.filas[0]).not.toHaveProperty("objeto");
  expect(paginaContratos(corte, c.proveedor.nombre, 0).total).toBe(0);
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

class NodoDom {
  nodeType: number;
  nodeName: string;
  tagName: string;
  nodeValue: string | null;
  childNodes: NodoDom[] = [];
  parentNode: NodoDom | null = null;
  ownerDocument: DocumentoDom;
  namespaceURI = "http://www.w3.org/1999/xhtml";
  style: Record<string, string> = {};
  attrs = new Map<string, string>();
  constructor(
    doc: DocumentoDom,
    type: number,
    name: string,
    value: string | null = null,
  ) {
    this.ownerDocument = doc;
    this.nodeType = type;
    this.nodeName = name;
    this.tagName = name;
    this.nodeValue = value;
  }
  get firstChild(): NodoDom | null {
    return this.childNodes[0] ?? null;
  }
  get lastChild(): NodoDom | null {
    return this.childNodes.at(-1) ?? null;
  }
  get textContent(): string {
    return this.nodeType === 3
      ? (this.nodeValue ?? "")
      : this.childNodes.map((c) => c.textContent).join("");
  }
  set textContent(v: string) {
    this.childNodes = v ? [new NodoDom(this.ownerDocument, 3, "#text", v)] : [];
  }
  appendChild(c: NodoDom) {
    if (c.parentNode) c.parentNode.removeChild(c);
    c.parentNode = this;
    this.childNodes.push(c);
    return c;
  }
  insertBefore(c: NodoDom, ref: NodoDom | null) {
    if (!ref) return this.appendChild(c);
    if (c.parentNode) c.parentNode.removeChild(c);
    c.parentNode = this;
    const i = this.childNodes.indexOf(ref);
    this.childNodes.splice(i >= 0 ? i : this.childNodes.length, 0, c);
    return c;
  }
  removeChild(c: NodoDom) {
    const i = this.childNodes.indexOf(c);
    if (i >= 0) this.childNodes.splice(i, 1);
    c.parentNode = null;
    return c;
  }
  setAttribute(k: string, v: string) {
    this.attrs.set(k, String(v));
  }
  removeAttribute(k: string) {
    this.attrs.delete(k);
  }
  addEventListener() {}
  removeEventListener() {}
  dispatchEvent() {
    return true;
  }
}

class DocumentoDom {
  nodeType = 9;
  defaultView: unknown;
  documentElement: NodoDom;
  body: NodoDom;
  activeElement: NodoDom | null = null;
  constructor(win: unknown) {
    this.defaultView = win;
    this.documentElement = new NodoDom(this, 1, "HTML");
    this.body = new NodoDom(this, 1, "BODY");
  }
  createElement(tag: string) {
    return new NodoDom(this, 1, tag.toUpperCase());
  }
  createTextNode(t: string) {
    return new NodoDom(this, 3, "#text", t);
  }
  createComment(t: string) {
    return new NodoDom(this, 8, "#comment", t);
  }
  addEventListener() {}
  removeEventListener() {}
}

test("al refrescar en la misma URL con una nueva huella, Contratos muestra la nueva primera página", async () => {
  const corte = await instantanea();
  if (!corte) throw Error("Falta el corte");
  const nuevo = nombresPublicos(corte);
  const anterior = { ...nuevo, contratos: nuevo.contratos.slice(1) };
  const primeraAnterior = paginaContratos(anterior, "", 0);
  const primeraNueva = paginaContratos(nuevo, "", 0);
  expect(primeraNueva.huella).not.toBe(primeraAnterior.huella);

  const g = globalThis as Record<string, unknown>;
  const respaldo = {
    window: g.window,
    document: g.document,
    navigator: g.navigator,
    IS_REACT_ACT_ENVIRONMENT: g.IS_REACT_ACT_ENVIRONMENT,
  };
  const win: Record<string, unknown> = {
    location: { search: "", href: "http://localhost/vista" },
    history: { replaceState() {} },
    addEventListener() {},
    removeEventListener() {},
    HTMLElement: NodoDom,
    HTMLIFrameElement: class extends NodoDom {},
    Node: NodoDom,
    Event: globalThis.Event,
  };
  const doc = new DocumentoDom(win);
  win.document = doc;
  Object.assign(g, {
    window: win,
    document: doc,
    navigator: { userAgent: "" },
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  let llamadas = 0;
  const cargar = async () => {
    llamadas += 1;
    return null;
  };
  const contenedor = doc.createElement("div");
  const root = createRoot(contenedor as unknown as Element);
  try {
    await act(async () => {
      root.render(
        <Contratos primera={primeraAnterior} inicial="" cargar={cargar} />,
      );
    });
    expect(contenedor.textContent).toContain(
      `${primeraAnterior.total} contratos`,
    );
    expect(contenedor.textContent).not.toContain(nuevo.contratos[0].id);

    await act(async () => {
      root.render(
        <Contratos primera={primeraNueva} inicial="" cargar={cargar} />,
      );
    });
    expect(contenedor.textContent).toContain(`${primeraNueva.total} contratos`);
    expect(contenedor.textContent).toContain(nuevo.contratos[0].id);
    expect(llamadas).toBe(0);
  } finally {
    await act(async () => {
      root.unmount();
    });
    for (const [k, v] of Object.entries(respaldo)) {
      if (v === undefined) delete g[k];
      else g[k] = v;
    }
  }
});

test("instantanea, nombresPublicos y huellaCorte reutilizan el mismo corte sin recalcularlo al paginar", async () => {
  const a = await instantanea();
  const b = await instantanea();
  if (!a || !b) throw Error("Falta el corte");
  expect(b).toBe(a);
  expect(nombresPublicos(b)).toBe(nombresPublicos(a));
  const datos = nombresPublicos(a);
  const huella = huellaCorte(datos);
  expect(huellaCorte(datos)).toBe(huella);
  expect(
    huellaCorte({ ...datos, contratos: datos.contratos.slice(1) }),
  ).not.toBe(huella);
});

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
