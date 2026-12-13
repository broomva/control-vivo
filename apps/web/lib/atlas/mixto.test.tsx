import { expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { Emergencia } from "@/components/atlas/emergencia";
import { Fondos } from "@/components/atlas/fondos";
import { SinMedidaDelReto } from "@/components/atlas/meta-del-reto";
import { Registros } from "@/components/atlas/registros";
import {
  contratosDeProveedores,
  ListaSenales,
  Territorio,
} from "@/components/atlas/territorio";
import { sumarCop } from "@/lib/formato";
import { muestra } from "./__fixtures__/sismo";
import { cobertura, fondos, pagosInformados } from "./fondos";
import { instantanea } from "./instantanea";
import { leerCoberturaDeLaMeta } from "./meta-del-reto";
import { validarProveedores } from "./opcionales";
import { textoPublico } from "./reproduccion";
import type { ContratoSecop, Reproduccion, Sismo } from "./sismo";

test("el enlace municipal selecciona la sede solicitada y avisa si no existe", () => {
  const ver = (municipio?: string) =>
    renderToStaticMarkup(
      <Territorio datos={muestra} senales={false} municipio={municipio} />,
    );
  for (const sede of muestra.territorio) {
    const html = ver(sede.divipola);
    expect(html).toContain(`<h2>${sede.municipio}</h2>`);
    expect(html).toContain('id="contratos"');
    expect(html).not.toContain("Municipio no encontrado");
  }
  expect(ver()).not.toContain("Municipio no encontrado");
  expect(ver("")).toContain("Municipio no encontrado");
  expect(ver("99999")).toContain("Municipio no encontrado");
});

const sinReporte: ContratoSecop = {
  ...muestra.contratos[0],
  plataforma: "secop_i",
  pagoDisponible: false,
  facturacionDisponible: false,
  entidad: { ...muestra.contratos[0].entidad, nitDisponible: false, nit: "" },
  pagadoCop: "0",
  facturadoCop: "0",
};
const informado: ContratoSecop = {
  ...muestra.contratos[1],
  pagoDisponible: true,
  facturacionDisponible: true,
  entidad: {
    ...muestra.contratos[1].entidad,
    divipola: sinReporte.entidad.divipola,
    nitDisponible: false,
    nit: "",
  },
  valorCop: "100",
  pagadoCop: "25",
  facturadoCop: "50",
};
const contratos = [sinReporte, informado];
const sinDato = "estado:sin_informacion";
const red = fondos(
  {
    ...muestra.flujo,
    nodos: [
      ...muestra.flujo.nodos,
      {
        capa: "estado",
        etiqueta: "sin_informacion",
        id: sinDato,
        valorCop: "0",
      },
    ],
  },
  contratos,
  false,
);
const totales = {
  ...muestra.meta.totales,
  contratos: contratos.length,
  valorCop: String(BigInt(sinReporte.valorCop) + 100n),
  pagadoCop: "25",
  facturadoCop: "50",
  contratosConPagoReportado: 1,
  contratosConFacturacionReportada: 1,
};
const mixto: Sismo = {
  ...muestra,
  contratos,
  meta: { ...muestra.meta, totales },
  territorio: [{ ...muestra.territorio[0], ...totales }],
  flujo: { capas: muestra.flujo.capas, nodos: red.nodos, enlaces: red.pasos },
};

test("las filas de SECOP I sin reporte no presentan los importes neutros como pagos", () => {
  const fila = renderToStaticMarkup(<Registros filas={[sinReporte]} />);
  expect(fila).toContain("Pago · Sin información");
  expect(fila).toContain("Facturación · Sin información");
  expect(fila).toContain("Ver en SECOP I ↗");
  expect(fila).not.toContain("$ 0");
  expect(pagosInformados(contratos).avance).toBe(2500);
  expect(cobertura(muestra.contratos)).toBeUndefined();
  for (const panel of [
    <Fondos key="flujo" datos={mixto} />,
    <Territorio key="mapa" datos={mixto} senales={false} />,
  ]) {
    const html = renderToStaticMarkup(panel);
    expect(html).toContain("1 de 2 contratos con pago reportado");
    expect(html).toContain("25 %");
    expect(html).toContain("Sin información");
  }
});

test("dos entidades sin NIT se distinguen por nombre y el importe sin información conserva su propio estado", () => {
  for (const c of contratos) {
    const nodo = red.nodos.find((n) => n.etiqueta === c.entidad.nombre);
    expect(red.porNodo.get(nodo?.id ?? "")).toEqual(new Set([c.id]));
  }
  expect(red.nodos.find((n) => n.id === sinDato)).toMatchObject({
    etiqueta: "Sin información",
    valorCop: sinReporte.valorCop,
  });
  expect(red.pasos.find((p) => p.destino === sinDato)?.pagadoCop).toBeNull();
  expect(red.porNodo.get(sinDato)).toEqual(new Set([sinReporte.id]));
});

test("los conteos del archivo no pueden contradecir las filas que sustentan el avance", () => {
  for (const n of [0, 1, 2, 5]) {
    const conteos = {
      contratosConPagoReportado: n,
      contratosConFacturacionReportada: n,
    };
    expect(cobertura([informado, informado], conteos)).toEqual({
      total: 2,
      pagos: 2,
      facturas: 2,
    });
    expect(cobertura(contratos, conteos)).toEqual({
      total: 2,
      pagos: 1,
      facturas: 1,
    });
  }
});

test("si falta el estado sin información, el flujo conserva el dinero en cada capa y enlaza el contrato", () => {
  for (const completo of [false, true]) {
    const vista = fondos(muestra.flujo, contratos, completo);
    for (const capa of muestra.flujo.capas) {
      expect(
        sumarCop(
          ...vista.nodos.filter((n) => n.capa === capa).map((n) => n.valorCop),
        ),
      ).toBe(totales.valorCop);
    }
    expect(vista.pasos.find((p) => p.destino === sinDato)).toMatchObject({
      valorCop: sinReporte.valorCop,
      pagadoCop: null,
      contratos: 1,
    });
    expect(vista.porNodo.get(sinDato)).toEqual(new Set([sinReporte.id]));
  }
  expect(muestra.flujo.nodos.some((n) => n.id === sinDato)).toBe(false);
});

test("una entidad sin coincidencia por nombre nunca se enlaza por NIT vacío o marcado como no disponible", () => {
  const entidad = {
    ...sinReporte.entidad,
    nombre: "Instituto sin nodo individual",
  };
  const flujo: Sismo["flujo"] = {
    ...mixto.flujo,
    nodos: [
      ...mixto.flujo.nodos,
      {
        id: "entidad:",
        capa: "entidad",
        etiqueta: "Nodo vacío",
        valorCop: "0",
      },
      {
        id: "entidad:999",
        capa: "entidad",
        etiqueta: "Otra entidad nominal",
        valorCop: "0",
      },
      {
        id: "entidad:otras",
        capa: "entidad",
        etiqueta: "Otras entidades",
        valorCop: "0",
      },
    ],
  };
  for (const campos of [
    { nit: "", nitDisponible: undefined },
    { nit: "999", nitDisponible: false },
  ]) {
    const vista = fondos(
      flujo,
      [{ ...sinReporte, entidad: { ...entidad, ...campos } }],
      false,
    );
    expect(vista.porNodo.get("entidad:otras")).toEqual(
      new Set([sinReporte.id]),
    );
  }
});

test("advertencias y señales explican la fuente sin identificadores técnicos en el texto", () => {
  const datos = {
    ...muestra,
    meta: {
      ...muestra.meta,
      fuentes: [
        ...muestra.meta.fuentes,

        {
          ...muestra.meta.fuentes[0],
          id: "cb9c-h8sn",
          nombre: "SECOP II - Adiciones",
        },
      ],
      advertencias: [
        "UNGRD Emergencias V2 (2343-nuqp) cubre 2024-2025.",
        "Emergencias (2343-nuqp) solo contiene eventos de 2025.",
        "Se observaron 287 adiciones en cb9c-h8sn para el conjunto.",
        "4 contratos con tipodocproveedor distinto de NIT.",
        "El campo objeto se omite (null) por defecto.",
      ],
    },
    proveedores: [
      {
        ...muestra.proveedores[0],
        senales: [
          {
            codigo: "REGISTRO_SECOP_POSTERIOR",
            detalle: "Registrado en SECOP II (qmzu-gj57) el 2026-08-21.",
          },
        ],
      },
    ],
  };
  const flujo = renderToStaticMarkup(<Fondos datos={datos} />);
  expect(flujo).not.toMatch(/2343-nuqp|cb9c-h8sn|tipodocproveedor|\(null\)/);
  expect(flujo).toContain("287 adiciones en SECOP II - Adiciones");
  expect(flujo).toContain("UNGRD Emergencias V2 cubre 2024-2025.");
  expect(flujo).toContain("Emergencias solo contiene eventos de 2025.");
  const proveedores = renderToStaticMarkup(
    <Territorio datos={datos} senales />,
  );
  expect(proveedores).toContain("Registrado en SECOP II el 2026-08-21.");
  expect(proveedores).not.toContain("(qmzu-gj57)");
  expect(proveedores).toContain("https://www.datos.gov.co/d/qmzu-gj57");
});

test("el año del censo proviene del nombre de la fuente y se omite el intermediario", () => {
  const necesidad = {
    fuente: {
      nombre: "DANE · Censo Nacional de Población y Vivienda 2005",
      via: "Croma",
      extraidoEn: "",
    },
    municipios: [
      {
        codigo: sinReporte.entidad.divipola,
        poblacion: 1000,
        hogares: 100,
        ipm: 5,
        viviendasSinAcueducto: 4,
      },
    ],
    limites: ["Los valores nulos indican que faltan datos (null)."],
  };
  const html = renderToStaticMarkup(
    <Territorio datos={{ ...mixto, necesidad }} senales={false} />,
  );
  expect(html).toContain("Contratado por habitante (censo 2005)");
  expect(html).not.toContain("vía Croma");
  expect(html).toContain("«Sin dato» indica que faltan datos.");
});

test("Cobertura explica si no puede ubicar la capa y conserva el selector", () => {
  const ver = (municipio?: string) =>
    renderToStaticMarkup(
      <Emergencia
        detalle={{
          actores: [],
          proveedores: [],
          compromisos: [],
          facturas: [],
          alertas: [],
          asignaciones: municipio
            ? [
                {
                  asignacionId: "asignacion",
                  actorId: "actor",
                  rubroId: "rubro",
                  proveedorId: "proveedor",
                  municipio,
                  concepto: "Compra",
                  montoCop: "1",
                  pagadoCop: "0",
                },
              ]
            : [],
          necesidades: [],
        }}
      />,
    );
  const sinPuntos = ver("Sin ubicación");
  expect(sinPuntos).toContain("Sin coordenadas verificables");
  expect(sinPuntos).toContain('aria-label="Municipio"');
  expect(sinPuntos).not.toContain("<svg");
  expect(ver()).toContain("Sin registros para ubicar");
  const conPuntos = ver("Medellín");
  expect(conPuntos).toContain("<circle");
  expect(conPuntos).not.toContain("Sin coordenadas verificables");
});

test("solo varios actores sugieren duplicación, el exceso se indica por separado", () => {
  for (const variosActores of [false, true])
    for (const sobrecobertura of [false, true]) {
      const html = renderToStaticMarkup(
        <Emergencia
          detalle={{
            actores: [],
            proveedores: [],
            compromisos: [],
            asignaciones: [],
            facturas: [],
            alertas: [],
            necesidades: [
              {
                necesidadId: "kits",
                municipioCodigo: "05001",
                municipio: "Medellín",
                concepto: "Kits de aseo",
                unidad: "kit",
                prioridad: 1,
                cantidadNecesaria: "10",
                cantidadCubierta: sobrecobertura ? "12" : "10",
                cantidadFaltante: "0",
                actores: [],
                variosActores,
                sobrecobertura,
                posibleDuplicado: variosActores || sobrecobertura,
              },
            ],
          }}
        />,
      );
      expect(html.includes("Posible duplicado")).toBe(variosActores);
      expect(html.includes("Sobrecobertura")).toBe(sobrecobertura);
    }
});

test("un pago reportado en cero sobre contratos de valor cero tiene avance cero", () => {
  const cero = {
    ...informado,
    valorCop: "0",
    pagadoCop: "0",
    facturadoCop: "0",
  };
  expect(pagosInformados([sinReporte, cero])).toEqual({
    cantidad: 1,
    pagado: "0",
    avance: 0,
  });
});

test("una señal muestra 'registro actualizado el' solo para fecha de fila y 'corte del' para fecha de corte", () => {
  const senal = {
    codigo: "REGISTRO_SECOP_POSTERIOR",
    detalle:
      "Registrado en SECOP II el 2026-08-20, en o después de la fecha del sismo.",
    fuente: "qmzu-gj57",
  };
  for (const [fechaFuente, tipoFechaFuente, esperada] of [
    [undefined, undefined, null],
    [
      "2025-03-18",
      "registro" as const,
      "SECOP II · Proveedores registrados, registro actualizado el 2025-03-18",
    ],
    [
      "2026-12-12",
      "corte" as const,
      "SECOP II · Proveedores registrados, corte del 2026-12-12",
    ],
  ] as const) {
    const datos = {
      ...muestra,
      proveedores: [
        {
          ...muestra.proveedores[0],
          senales: [{ ...senal, fechaFuente, tipoFechaFuente }],
        },
      ],
    };
    const html = renderToStaticMarkup(<Territorio datos={datos} senales />);
    expect(html).not.toContain("registro del ");
    if (esperada) {
      expect(html).toContain(esperada);
      if (tipoFechaFuente === "corte") {
        expect(html).not.toContain("registro actualizado el 2026-12-12");
      }
    } else {
      expect(html).not.toContain("registro actualizado el");
      expect(html).not.toContain("corte del");
    }
  }
});

test("una nota sin señal se puede consultar y no incrementa el número con señales", () => {
  const notaRegistro = "Sin dato de registro mercantil en la fuente abierta.";
  const empresa = { ...muestra.proveedores[1], notaRegistro, senales: [] };
  const datos = {
    ...muestra,
    proveedores: [muestra.proveedores[0], empresa],
    contratos: [
      muestra.contratos[0],
      {
        ...muestra.contratos[0],
        id: "nota",
        proveedor: { ...muestra.contratos[1].proveedor },
      },
    ],
  };
  const html = renderToStaticMarkup(<Territorio datos={datos} senales />);
  expect(html).toContain(
    `<option value="${empresa.nit}">${empresa.nombre}</option>`,
  );
  expect(html).toContain("1 con señales");
  const seleccion = contratosDeProveedores(
    datos.contratos,
    [muestra.proveedores[0]],
    empresa.nit,
  );
  expect(seleccion.map((c) => c.id)).toEqual(["nota"]);
  expect(
    renderToStaticMarkup(
      <ListaSenales
        empresasLocales={[empresa]}
        locales={seleccion}
        fuentes={datos.meta.fuentes}
      />,
    ),
  ).toBe("");
  expect(html).not.toContain(notaRegistro);
  expect(html).not.toContain(`<p class="revision">${notaRegistro}</p>`);
  expect(
    renderToStaticMarkup(<Territorio datos={datos} senales={false} />),
  ).toContain(notaRegistro);
});

test("un pago que supera el total tampoco se presenta como un avance exacto del 100 %", () => {
  expect(
    pagosInformados([{ ...informado, valorCop: "100000", pagadoCop: "100001" }])
      .avance,
  ).toBe(10001);
});

const conNota = {
  ...muestra.proveedores[1],
  notaRegistro: "Registro (null) sin confirmar.",
  senales: [],
};
test("comparar no incorpora fichas sin señales a la lista de revisión", () => {
  const grupo = { n: 0, valorCop: "0" };
  const motor: Reproduccion = {
    corteDatos: "prueba",
    motorCommit: "prueba",
    limites: [],
    porAlerta: [],
    totales: {
      contratos: 0,
      valorCop: "0",
      permitidos: grupo,
      bloqueados: grupo,
      noEvaluados: grupo,
      revision: { ...grupo, soloPorDatoNoPublico: grupo },
    },
    contratos: [],
  };
  for (const simulacion of [motor, undefined]) {
    const html = renderToStaticMarkup(
      <ListaSenales
        empresasLocales={[muestra.proveedores[0], conNota]}
        locales={muestra.contratos}
        simulacion={simulacion}
        fuentes={muestra.meta.fuentes}
      />,
    );
    expect(html).toContain(muestra.proveedores[0].nombre);
    expect(html).not.toContain(conNota.nombre);
  }
});

test("el conjunto con señales excluye municipios y contratos de proveedores que solo tienen nota", () => {
  const datos = {
    ...muestra,
    proveedores: [muestra.proveedores[0], conNota],
    contratos: muestra.contratos.slice(0, 2),
  };
  const html = renderToStaticMarkup(<Territorio datos={datos} senales />);
  expect(html).toContain(muestra.contratos[0].entidad.municipio);
  expect(html).not.toContain(muestra.contratos[1].entidad.municipio);
  expect(html).not.toContain(muestra.contratos[1].id);
});

test("una nota se limpia y solo se asocia a una persona jurídica", () => {
  for (const tipo of ["juridica", "natural"] as const) {
    const c = {
      ...muestra.contratos[1],
      proveedor: { ...muestra.contratos[1].proveedor, tipo },
    };
    const datos = { ...muestra, proveedores: [conNota], contratos: [c] };
    const html = renderToStaticMarkup(
      <Territorio datos={datos} senales={false} />,
    );
    expect(html.includes("Registro sin confirmar.")).toBe(tipo === "juridica");
    expect(html).not.toContain("(null)");
  }
});

test("se acota el color sin recortar el porcentaje y se omite el avance sin base", () => {
  const datos = { ...mixto, contratos: [{ ...informado, pagadoCop: "150" }] };
  const html = renderToStaticMarkup(
    <Territorio datos={datos} senales={false} />,
  );
  expect(html).toContain("150 %");
  expect(html).toContain("var(--tinta) 100%,");
  expect(html).not.toContain("var(--tinta) 150%,");
  expect(
    pagosInformados([{ ...informado, valorCop: "0", pagadoCop: "7" }]),
  ).toEqual({ cantidad: 1, pagado: "7", avance: null });
});

test("el texto conserva palabras y códigos ajenos al catálogo de fuentes", () => {
  expect(
    textoPublico("Coca-Cola, alto-bajo y (abcd-1234).", muestra.meta.fuentes),
  ).toBe("Coca-Cola, alto-bajo y (abcd-1234).");
});

test("sin indicadores por fila el conteo publicado no demuestra cobertura", () => {
  const filas = muestra.contratos.slice(0, 2);
  const resumen = {
    contratosConPagoReportado: 0,
    contratosConFacturacionReportada: 0,
  };
  expect(cobertura(filas, resumen)).toEqual({
    total: 2,
    pagos: null,
    facturas: null,
  });
  const html = renderToStaticMarkup(
    <Fondos
      datos={{
        ...mixto,
        contratos: filas,
        meta: { ...mixto.meta, totales: { ...totales, ...resumen } },
      }}
    />,
  );
  expect(html).toContain("Cobertura de pago desconocida");
  expect(html).toContain("<small>Cobertura desconocida</small>");
  expect(html).not.toContain("2 de 2 contratos con pago reportado");
});

test("el lector conserva la señal sin fechas inventadas ni tipos incorrectos", () => {
  const p = muestra.proveedores[0];
  for (const fechaFuente of [
    "2025-13-45",
    "2025-02-29",
    "2025-04-31",
    "20250318",
    "ayer por la tarde",
    17,
    undefined,
    "2024-02-29",
  ]) {
    const proveedores = validarProveedores(
      [
        {
          ...p,
          notaRegistro: { texto: "dato incorrecto" },
          senales: [{ ...p.senales[0], fechaFuente, fuente: 42 }],
        },
      ],
      muestra.meta.fuentes,
    );
    expect(proveedores).toHaveLength(1);
    expect(proveedores[0].notaRegistro).toBeUndefined();
    expect(proveedores[0].senales[0].fuente).toBeUndefined();
    const html = renderToStaticMarkup(
      <Territorio datos={{ ...muestra, proveedores }} senales />,
    );
    expect(html.includes("corte del 2024-02-29")).toBe(
      fechaFuente === "2024-02-29",
    );
    expect(html).toContain(p.senales[0].detalle);
  }
});

test("la fuente de una señal solo puede elegir un identificador publicado en el corte", () => {
  const p = muestra.proveedores[0];
  for (const fuente of ["otras palabras", "abcd-1234", "jbjy-vk9h"]) {
    const proveedores = validarProveedores(
      [{ ...p, senales: [{ ...p.senales[0], fuente }] }],
      muestra.meta.fuentes,
    );
    const valida = fuente === "jbjy-vk9h";
    expect(proveedores[0].senales[0].fuente).toBe(valida ? fuente : undefined);
    const html = renderToStaticMarkup(
      <Territorio datos={{ ...muestra, proveedores }} senales />,
    );
    expect(html).toContain(muestra.meta.fuentes[valida ? 0 : 1].nombre);
    if (!valida) expect(html).not.toContain(fuente);
  }
});

test("la instantánea conserva fichas incompletas y cuenta descartes sin publicar su contenido", async () => {
  const empresa = muestra.proveedores[0];
  const archivos = {
    ...muestra,
    proveedores: [
      { ...empresa, senales: [{ detalle: "incompleta" }, ...empresa.senales] },
      { ...conNota, senales: undefined },
      null,
    ],
  };
  const aviso = spyOn(console, "warn").mockImplementation(() => {});
  try {
    const datos = await instantanea(async (archivo) =>
      JSON.stringify(archivos[archivo]),
    );
    expect(datos?.proveedores).toHaveLength(2);
    expect(datos?.proveedores[0].senales).toEqual(empresa.senales);
    expect(datos?.proveedores[1].senales).toEqual([]);
    expect(aviso).toHaveBeenCalledWith("Atlas · registros descartados", {
      proveedores: 1,
      senales: 1,
    });
  } finally {
    aviso.mockRestore();
  }
});

test("un proveedor con nota y señales se identifica una sola vez en el panel", () => {
  const empresa = {
    ...muestra.proveedores[0],
    notaRegistro: "Registro consultado.",
  };
  const html = renderToStaticMarkup(
    <Territorio datos={{ ...muestra, proveedores: [empresa] }} senales />,
  );
  expect(html.split(`<strong>${empresa.nombre}</strong>`)).toHaveLength(2);
  expect(html).toContain("Registro consultado.");
  expect(html).toContain(empresa.senales[0].detalle);
  expect(html).toContain("Las señales orientan");
});

test("el Atlas dice que la meta del reto no se mide en los registros públicos, con conteos de los archivos", async () => {
  const carpeta = join(import.meta.dir, "../../public/datos/sismo");
  const json = (archivo: string) =>
    JSON.parse(readFileSync(join(carpeta, `${archivo}.json`), "utf8"));
  // Los conteos esperados, calculados aquí de los archivos publicados.
  const ids = new Set((json("contratos") as { id: string }[]).map((c) => c.id));
  const unidos = (archivo: string) =>
    new Set(
      (json(archivo).registros as { id: string }[])
        .map((r) => r.id)
        .filter((id) => ids.has(id)),
    );
  const facturas = unidos("facturas");
  const entregas = unidos("entregas");
  const ambas = [...facturas].filter((id) => entregas.has(id)).length;
  const cobertura = await leerCoberturaDeLaMeta(async (archivo) =>
    readFileSync(join(carpeta, `${archivo}.json`), "utf8"),
  );
  expect(cobertura).toEqual({
    contratos: ids.size,
    conFactura: facturas.size,
    conEntrega: entregas.size,
    conAmbas: ambas,
  });
  if (!cobertura) throw new Error("sin corte");
  const texto = renderToStaticMarkup(<SinMedidaDelReto cobertura={cobertura} />)
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "");
  expect(texto).toBe(
    "Aquí no se puede medir qué parte del gasto tiene proveedor validado, rubro aprobado, factura y recibido (el reto lo reporta como «No se mide»). " +
      `De ${ids.size} contratos, el corte publica facturas con identificador de contrato para ${facturas.size} y registros de ejecución para ${entregas.size}; ${ambas} tienen ambos. ` +
      "Una fecha de entrega publicada no certifica el recibo a satisfacción, y el CUFE de las facturas no se verificó ante la DIAN.",
  );
  expect(texto).not.toContain("demostración");
  const pagina = readFileSync(
    join(import.meta.dir, "../../app/atlas/page.tsx"),
    "utf8",
  );
  expect(pagina).toContain("<SinMedidaDelReto cobertura={cobertura} />");
});
