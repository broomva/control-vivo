import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { esRubroConocido, nombreRubro } from "@/lib/atlas/reproduccion";
import contratos from "@/public/datos/sismo/contratos.json";
import facturas from "@/public/datos/sismo/facturas.json";
import reproduccion from "@/public/datos/sismo/reproduccion.json";
import { type Caso, rastreable, red } from "./modelo";
import { casosSecop } from "./secop";

const casos = casosSecop();

test("cada arista de financiación, factura y pago corresponde al contrato en el corte", () => {
  expect(casos).toHaveLength(contratos.length);
  const porId = new Map(contratos.map((c) => [c.id, c]));
  const filas = Map.groupBy(facturas.registros, (f) => f.id);
  const rubros = new Map(reproduccion.contratos.map((e) => [e.id, e.rubro]));

  for (const c of casos) {
    const fuente = porId.get(c.id);
    if (!fuente) throw new Error(c.id);
    const { enlaces, nodos } = red(c);
    expect(
      enlaces.every(
        (e) =>
          nodos.some((n) => n.id === e.de) && nodos.some((n) => n.id === e.a),
      ),
    ).toBe(true);
    const totalFuentes = Object.values(fuente.fuentes).reduce(
      (s, v) => s + BigInt(v),
      0n,
    );
    expect(
      enlaces
        .filter((e) => e.accion === "asigna")
        .reduce((s, e) => s + BigInt(e.valor ?? 0), 0n),
    ).toBe(totalFuentes);
    expect(enlaces.find((e) => e.accion === "contrata")?.valor).toBe(
      fuente.valorCop,
    );
    expect(enlaces.find((e) => e.accion === "paga")?.valor).toBe(
      fuente.pagadoCop,
    );
    const docs = filas.get(c.id);
    if (docs) {
      const aristaFactura = enlaces.find((e) => e.accion === "factura");
      expect(aristaFactura).toBeDefined();
      if (docs.some((d) => d.valorTotalCop === null)) {
        expect(aristaFactura?.valor).toBeNull();
      } else {
        const sumaFacturas = docs.reduce(
          (s, d) => s + BigInt(d.valorTotalCop ?? 0),
          0n,
        );
        expect(aristaFactura?.valor).toBe(sumaFacturas.toString());
      }
    }
    const esperadoRastreable =
      BigInt(fuente.pagadoCop ?? 0) > 0n && totalFuentes > 0n;
    expect(enlaces.some((e) => e.ruta)).toBe(esperadoRastreable);
    expect(rastreable(c)).toBe(esperadoRastreable);
    for (const e of enlaces.filter((e) => e.ruta))
      expect(["asigna", "contrata", "paga"]).toContain(e.accion);

    const codigoRubro = rubros.get(c.id);
    expect(c.rubro).toBe(
      esRubroConocido(codigoRubro) ? nombreRubro(codigoRubro) : undefined,
    );
  }
});

test("contratos concretos del corte producen los nodos, montos, rubros y rutas esperados", () => {
  const pagado = casos.find((c) => c.id === "CO1.PCCNTR.10055884");
  expect(pagado).toBeDefined();
  if (!pagado) throw new Error("Falta CO1.PCCNTR.10055884");
  expect(pagado.entidad).toBe("ALCALDIA MUNICIPIO DE MANZANARES");
  expect(pagado.municipio).toBe("MANZANARES");
  expect(pagado.valor).toBe("11100000");
  expect(pagado.pagado).toBe("3700000");
  expect(pagado.rubro).toBe(nombreRubro("ALOJAMIENTO"));
  expect(pagado.fuentes).toEqual([{ nombre: "SGP", valor: "11100000" }]);
  const redPagado = red(pagado);
  expect(redPagado.enlaces.filter((e) => e.ruta)).toEqual([
    {
      de: "fuente-0",
      a: "entidad",
      valor: "11100000",
      accion: "asigna",
      ruta: true,
    },
    {
      de: "entidad",
      a: "contrato",
      valor: "11100000",
      accion: "contrata",
      ruta: true,
    },
    {
      de: "contrato",
      a: "pago",
      valor: "3700000",
      accion: "paga",
      ruta: true,
    },
  ]);

  const sinPago = casos.find((c) => c.id === "CO1.PCCNTR.9792776");
  expect(sinPago).toBeDefined();
  if (!sinPago) throw new Error("Falta CO1.PCCNTR.9792776");
  expect(sinPago.entidad).toBe("MUNICIPIO DE PALESTINA CALDAS");
  expect(sinPago.valor).toBe("6500000");
  expect(sinPago.pagado).toBe("0");
  expect(sinPago.rubro).toBe(nombreRubro("ALIMENTACION"));
  expect(red(sinPago).enlaces.some((e) => e.ruta)).toBe(false);
});

test("rastreable exige fuente con monto positivo y pago registrado mayor que cero", () => {
  const base: Caso = {
    id: "CO1.PCCNTR.TEST",
    origen: "SECOP II",
    entidad: "Entidad",
    proveedor: "Proveedor",
    municipio: "PEREIRA",
    departamento: "RISARALDA",
    fecha: "2026-09-01",
    concepto: "Suministro",
    valor: "1000",
    fuentes: [{ nombre: "SGP", valor: "1000" }],
    facturas: [],
    entregas: [],
    pagado: "500",
    pagos: [],
    senales: [],
  };
  expect(rastreable(base)).toBe(true);
  expect(rastreable({ ...base, pagado: "0" })).toBe(false);
  expect(rastreable({ ...base, pagado: null })).toBe(false);
  expect(rastreable({ ...base, fuentes: [] })).toBe(false);
  expect(
    rastreable({
      ...base,
      pagado: "0",
      plan: [{ estado: "Pagado", fecha: "2026-09-02", valor: "500" }],
    }),
  ).toBe(false);
});

test("secop.ts no importa desde scripts/ fuera de apps/web", async () => {
  const codigo = await readFile(join(import.meta.dir, "secop.ts"), "utf8");
  expect(codigo).not.toMatch(/from\s+["'][^"']*scripts\//);
});

test("solo nombres publicables y sin campos de documento ni códigos de rubro", () => {
  for (const c of casos) {
    for (const nombre of [c.proveedor, c.entidad])
      expect(nombre).not.toMatch(/^[\d.\s-]+$/);
    expect(JSON.stringify(c)).not.toMatch(
      /"(nit|documento|rubroCodigo|codigo|verificacion)":/,
    );
  }
  expect(casos.some((c) => !c.proveedor)).toBe(true);
  expect(casos.some((c) => c.senales.length > 0)).toBe(true);
});

test("solo el valor pagado permite seguir el dinero, sin repartirlo entre fuentes", () => {
  const conPlan = casos.filter((c) => c.plan?.length && c.pagado === "0");
  expect(conPlan.length).toBeGreaterThan(0);
  for (const c of conPlan) {
    expect(red(c).enlaces.some((e) => e.ruta)).toBe(false);
  }
  const varias = casos.filter(
    (c) => c.fuentes.length > 1 && BigInt(c.pagado ?? 0) > 0n,
  );
  expect(varias.length).toBeGreaterThan(0);
  for (const c of varias) {
    const ruta = red(c).enlaces.filter((e) => e.ruta);
    expect(ruta.filter((e) => e.accion === "asigna")).toHaveLength(
      c.fuentes.length,
    );
    expect(ruta.filter((e) => e.accion === "paga")).toEqual([
      {
        de: "contrato",
        a: "pago",
        valor: c.pagado,
        accion: "paga",
        ruta: true,
      },
    ]);
  }
});

test("la sede, el rubro estimado y la ejecución en SECOP no acreditan transferencias o recibidos", () => {
  const conEntrega = casos.filter((c) => c.entregas.length);
  expect(conEntrega.length).toBeGreaterThan(0);
  for (const c of conEntrega) {
    const { enlaces, nodos } = red(c);
    expect(enlaces.find((e) => e.a === "recibido")).toMatchObject({
      accion: "reporta",
      valor: null,
      ruta: false,
    });
    expect(enlaces.some((e) => e.accion === "recibe")).toBe(false);
    expect(
      enlaces
        .filter((e) => ["sede", "clasifica"].includes(e.accion))
        .every((e) => e.valor === null && !e.ruta),
    ).toBe(true);
    if (c.rubro)
      expect(nodos.find((n) => n.tipo === "rubro")?.titulo).toBe(
        "Rubro estimado",
      );
  }
});

test("los contratos sin rubro identificable en reproduccion.json quedan sin rubro y conservan el caso inicial", () => {
  expect(esRubroConocido("sin rubro identificable")).toBe(false);
  expect(esRubroConocido("SIN_MAPEO")).toBe(false);
  expect(esRubroConocido("RUBRO_INEXISTENTE")).toBe(false);
  expect(esRubroConocido(undefined)).toBe(false);
  expect(esRubroConocido("ALIMENTACION")).toBe(true);
  expect(esRubroConocido("Alimentación")).toBe(true);

  const sinMapeoIds = new Set(
    reproduccion.contratos
      .filter((e) => !esRubroConocido(e.rubro))
      .map((e) => e.id),
  );
  expect(sinMapeoIds.size).toBe(910);
  for (const c of casos) {
    if (sinMapeoIds.has(c.id)) {
      expect(c.rubro).toBeUndefined();
      expect(red(c).nodos.some((n) => n.tipo === "rubro")).toBe(false);
    }
  }
  const inicial = casos.find((c) => c.rubro && rastreable(c));
  expect(inicial?.id).toBe("CO1.PCCNTR.9903198");
  expect(inicial?.rubro).toBe(nombreRubro("ALIMENTACION"));
});
