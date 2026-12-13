import { expect, test } from "bun:test";
import type { Tablero } from "@control-vivo/ontology";
import { renderToStaticMarkup } from "react-dom/server";
import { CabeceraTotal } from "./tablero";

function tablero(facturadoEnRevisionCop: string): Tablero {
  return {
    workspaceId: "prueba",
    nombre: "Prueba",
    perfil: "fondo_milagro",
    totalComprometidoCop: "100000000",
    rubros: [],
    facturadoCop: "12000000",
    facturadoEnRevisionCop,
    alertasAbiertas: 2,
    actualizadoEn: "2026-12-12T12:00:00Z",
  };
}

const html = (enRevision: string) =>
  renderToStaticMarkup(<CabeceraTotal tablero={tablero(enRevision)} />);

test("sin facturas en revisión no se imprime la línea de revisión", () => {
  const sin = html("0");
  expect(sin).toContain("Facturado con soporte validado");
  expect(sin).toContain("$ 12.000.000");
  expect(sin).not.toContain("en revisión");
});

test("con facturas en revisión, el monto aparece aparte del facturado", () => {
  const con = html("7000000");
  expect(con).toContain("$ 12.000.000");
  expect(con).toContain("Más $ 7.000.000 en facturas en");
  expect(con).not.toContain("$ 19.000.000");
});
