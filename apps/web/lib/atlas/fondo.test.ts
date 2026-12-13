import { expect, test } from "bun:test";
import { sumarCop } from "@/lib/formato";
import { fondoPrueba } from "./__fixtures__/fondo";
import { muestra } from "./__fixtures__/sismo";
import { comprometido, conexiones, redFondo } from "./fondo";
import { compactar, fondos } from "./fondos";
import { conDecisiones, mismoCorte } from "./reproduccion";
import type { Reproduccion } from "./sismo";

test("el fondo vacío no tiene compromisos y la primera lectura no genera movimiento", () => {
  expect(
    comprometido({
      ...fondoPrueba,
      ultimoEvento: null,
      nodos: [],
      enlaces: [],
    }),
  ).toBe("0");
  expect(comprometido(fondoPrueba)).toBe("100");
  const red = redFondo(fondoPrueba);
  expect(red.pasos.some((p) => p.cambio)).toBe(false);
  const diagrama = compactar(red, fondoPrueba.capas, "", 3);
  expect(diagrama.columnas.map((c) => c[0].capa)).toEqual(fondoPrueba.capas);
  const { visibles, rutas } = conexiones(diagrama.pasos, "etapa:pagado");
  expect(visibles.has("a")).toBe(true);
  expect(visibles.has("etapa:facturado")).toBe(false);
  expect(rutas.size).toBe(4);
});

test("al avanzar la espina solo se animan los enlaces cuyo monto cambió", () => {
  const pago = {
    ...fondoPrueba,
    enlaces: fondoPrueba.enlaces.map((p) =>
      p.origen === "p" ? { ...p, valorCop: "50" } : p,
    ),
  };
  expect(redFondo(pago, fondoPrueba).pasos.some((p) => p.cambio)).toBe(false);
  const { pasos } = redFondo({ ...pago, ultimoEvento: "10" }, fondoPrueba);
  expect(pasos.filter((p) => p.cambio).map((p) => p.destino)).toEqual([
    "etapa:pagado",
    "etapa:facturado",
  ]);
});

test("el motor solo se cruza con los mismos contratos y corte y conserva los montos de cada semana", () => {
  const grupo = { n: 0, valorCop: "0" };
  const r: Reproduccion = {
    totales: {
      valorCop: muestra.meta.totales.valorCop,
      contratos: muestra.contratos.length,
      permitidos: grupo,
      revision: { ...grupo, soloPorDatoNoPublico: grupo },
      bloqueados: grupo,
      noEvaluados: grupo,
    },
    porAlerta: [],
    corteDatos: muestra.meta.corteDatos,
    motorCommit: "prueba",
    limites: [],
    contratos: muestra.contratos.map((c, i) => ({
      id: c.id,
      rubro: null,
      alertas: [],
      decision: i % 2 ? "revision" : "permitido",
    })),
  };
  expect(mismoCorte(r, r.corteDatos, muestra.contratos)).toBe(true);
  expect(mismoCorte(r, "otro", muestra.contratos)).toBe(false);
  expect(mismoCorte(r, r.corteDatos, muestra.contratos.slice(1))).toBe(false);
  const filas = muestra.contratos.slice(0, 5);
  const base = fondos(muestra.flujo, filas, false);
  const red = conDecisiones(base, filas, r);
  expect(red.nodos.some((n) => n.capa === "estado")).toBe(false);
  expect(red.porNodo.get("decision:revision")).toEqual(
    new Set([filas[1].id, filas[3].id]),
  );
  expect(
    sumarCop(
      ...red.nodos.filter((n) => n.capa === "decision").map((n) => n.valorCop),
    ),
  ).toBe(sumarCop(...filas.map((c) => c.valorCop)));
  expect(
    red.pasos
      .filter((e) => e.destino.startsWith("decision:"))
      .reduce((s, p) => s + p.contratos, 0),
  ).toBe(filas.length);
});
