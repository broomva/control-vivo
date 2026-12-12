import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Emergencia } from "@/components/atlas/emergencia";
import { Fondos } from "@/components/atlas/fondos";
import { Registros } from "@/components/atlas/registros";
import { Territorio } from "@/components/atlas/territorio";
import { sumarCop } from "@/lib/formato";
import { muestra } from "./__fixtures__/sismo";
import { cobertura, fondos, pagosInformados } from "./fondos";
import type { ContratoSecop, Sismo } from "./sismo";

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
      advertencias: [
        "Emergencias (2343-nuqp) cubre 2024-2025.",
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
  expect(flujo).toContain("287 adiciones");
  expect(flujo).toContain("Emergencias cubre 2024-2025.");
  const proveedores = renderToStaticMarkup(
    <Territorio datos={datos} senales />,
  );
  expect(proveedores).toContain("Registrado en SECOP II el 2026-08-21.");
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
    limites: [],
  };
  const html = renderToStaticMarkup(
    <Territorio datos={{ ...mixto, necesidad }} senales={false} />,
  );
  expect(html).toContain("Contratado por habitante (censo 2005)");
  expect(html).not.toContain("vía Croma");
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

test("una señal muestra el día del registro junto a su fuente solo si lo trae", () => {
  const senal = {
    codigo: "REGISTRO_SECOP_POSTERIOR",
    detalle: "Registro posterior al sismo.",
    fuente: "qmzu-gj57",
  };
  for (const fechaFuente of [undefined, "2025-03-18"]) {
    const datos = {
      ...muestra,
      proveedores: [
        { ...muestra.proveedores[0], senales: [{ ...senal, fechaFuente }] },
      ],
    };
    const html = renderToStaticMarkup(<Territorio datos={datos} senales />);
    expect(
      html.includes(
        "SECOP II · Proveedores registrados, registro del 2025-03-18",
      ),
    ).toBe(!!fechaFuente);
    if (!fechaFuente) expect(html).not.toContain("registro del");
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
  expect(html).toContain(`<p class="nota">${notaRegistro}</p>`);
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
