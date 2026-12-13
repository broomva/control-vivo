import { expect, test } from "bun:test";
import contratos from "@/public/datos/sismo/contratos.json";
import facturas from "@/public/datos/sismo/facturas.json";
import { rastreable, red } from "./modelo";
import { casosSecop } from "./secop";

const casos = casosSecop();
test("cada arista de financiación, factura y pago corresponde al contrato en el corte", () => {
  expect(casos).toHaveLength(contratos.length);
  const porId = new Map(contratos.map((c) => [c.id, c]));
  const filas = Map.groupBy(facturas.registros, (f) => f.id);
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
    expect(
      enlaces
        .filter((e) => e.accion === "asigna")
        .reduce((s, e) => s + BigInt(e.valor ?? 0), 0n),
    ).toBe(Object.values(fuente.fuentes).reduce((s, v) => s + BigInt(v), 0n));
    expect(enlaces.find((e) => e.accion === "contrata")?.valor).toBe(
      fuente.valorCop,
    );
    expect(enlaces.find((e) => e.accion === "paga")?.valor).toBe(
      fuente.pagadoCop,
    );
    const docs = filas.get(c.id);
    if (docs)
      expect(enlaces.find((e) => e.accion === "factura")?.valor).toBe(
        docs.some((d) => d.valorTotalCop === null)
          ? null
          : docs
              .reduce((s, d) => s + BigInt(d.valorTotalCop ?? 0), 0n)
              .toString(),
      );
    expect(enlaces.some((e) => e.ruta)).toBe(rastreable(c));
    for (const e of enlaces.filter((e) => e.ruta))
      expect(["asigna", "contrata", "paga"]).toContain(e.accion);
  }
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
