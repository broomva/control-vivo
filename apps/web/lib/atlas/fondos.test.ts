import { afterAll, beforeAll, expect, test } from "bun:test";
import { resolve } from "node:path";
import { sumarCop } from "@/lib/formato";
import { muestra } from "./__fixtures__/sismo";
import {
  compactar,
  fondos,
  pagosInformados,
  semanaIso,
  tramos,
} from "./fondos";
import { instantanea } from "./instantanea";
import { proveedor } from "./sismo";
import { fuenteSenal, puntoMunicipio } from "./territorio";

const cwd = process.cwd();
beforeAll(() => process.chdir(resolve(import.meta.dir, "../..")));
afterAll(() => process.chdir(cwd));

test("la instantánea conserva los montos de cada capa y permite seguir los contratos", async () => {
  const datos = (await instantanea()) ?? muestra;
  const { contratos, flujo, meta, territorio } = datos;
  expect(sumarCop(...contratos.map((c) => c.valorCop))).toBe(
    meta.totales.valorCop,
  );
  expect(contratos.length).toBe(meta.totales.contratos);
  const red = fondos(flujo, contratos, false);
  expect(red.pasos.length).toBe(flujo.enlaces.length);
  for (const enlace of flujo.enlaces) {
    const paso = red.pasos.find(
      (p) => p.origen === enlace.origen && p.destino === enlace.destino,
    );
    expect(paso?.valorCop).toBe(enlace.valorCop);
    expect(paso?.ids.size).toBe(enlace.contratos);
  }
  for (const capa of flujo.capas) {
    const deCapa = red.nodos.filter((n) => n.capa === capa);
    expect(sumarCop(...deCapa.map((n) => n.valorCop))).toBe(
      meta.totales.valorCop,
    );
    for (const n of deCapa.filter((n) => n.valorCop !== "0"))
      expect(red.porNodo.get(n.id)?.size).toBeGreaterThan(0);
  }
  for (const lugar of territorio)
    expect(puntoMunicipio(lugar.divipola)).toBeDefined();
});
test("cada semana y columna compactada conserva el dinero y los contratos vinculados", () => {
  const { flujo, contratos } = muestra;
  for (const semana of muestra.semanas) {
    const filas = contratos.filter(
      (c) => semanaIso(c.firmadoEn) <= semana.semana,
    );
    const red = fondos(flujo, filas, false);
    const vista = compactar(red, flujo.capas, "", 3);
    for (const nodos of vista.columnas) {
      expect(sumarCop(...nodos.map((n) => n.valorCop))).toBe(
        sumarCop(...filas.map((c) => c.valorCop)),
      );
      expect(
        new Set(nodos.flatMap((n) => [...(vista.porNodo.get(n.id) ?? [])]))
          .size,
      ).toBe(filas.length);
    }
  }
});
test("la factura sin pagar y el saldo sin facturar no cuentan como pagos", () => {
  const c = muestra.contratos[0];
  expect(
    tramos({ ...c, valorCop: "100", pagadoCop: "15", facturadoCop: "40" })
      .estados,
  ).toEqual({ pagado: 15n, facturado_sin_pagar: 25n, sin_facturar: 60n });
  expect(
    proveedor({
      ...c,
      proveedor: { tipo: "natural", id: "pn", nombre: "Reservado" },
    }),
  ).toBe("Proveedor anonimizado");
  expect(fuenteSenal("REGISTRO_SECOP_POSTERIOR")).toEqual(["qmzu-gj57"]);
  expect(puntoMunicipio("27660")).toBeDefined();
});

test("una sola agrupación de entidades conserva selección, contratos y pesos", async () => {
  const datos = await instantanea();
  if (!datos) throw new Error("Falta el corte de SECOP");
  const { flujo, contratos, meta } = datos;
  const red = fondos(flujo, contratos, true);
  const id = "entidad:otras_entidades";
  const originales = new Set(red.porNodo.get(id));
  for (const max of [3, 5]) {
    const vista = compactar(red, flujo.capas, id, max);
    const entidades = vista.columnas[flujo.capas.indexOf("entidad")];
    expect(
      entidades.filter((n) => /^otr/i.test(n.etiqueta)).map((n) => n.etiqueta),
    ).toEqual(["Otras entidades"]);
    expect(sumarCop(...entidades.map((n) => n.valorCop))).toBe(
      meta.totales.valorCop,
    );
    const ids = vista.pasos
      .filter((p) => p.destino === id)
      .flatMap((p) => [...p.ids]);
    expect(vista.porNodo.get(id)).toEqual(new Set(ids));
    expect(vista.porNodo.get(id)?.size).toBeGreaterThan(originales.size);
    expect(red.porNodo.get(id)).toEqual(originales);
  }
});

test("sin reporte de pago se excluyen tanto el monto como su base", () => {
  const c = {
    ...muestra.contratos[0],
    valorCop: "100",
    pagadoCop: null,
    facturadoCop: null,
  };
  expect(pagosInformados([c])).toEqual({
    cantidad: 0,
    pagado: null,
    avance: null,
  });
  expect(
    pagosInformados([c, { ...c, pagadoCop: "0" }, { ...c, pagadoCop: "50" }]),
  ).toEqual({ cantidad: 2, pagado: "50", avance: 2500 });
  expect(tramos(c).estados).toEqual({ sin_informacion: 100n });
  expect(tramos({ ...c, pagadoCop: "30" }).estados).toEqual({
    pagado: 30n,
    sin_informacion: 70n,
  });
});
