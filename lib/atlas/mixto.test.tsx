import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Fondos } from "@/components/atlas/fondos";
import { Registros } from "@/components/atlas/registros";
import { Territorio } from "@/components/atlas/territorio";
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
