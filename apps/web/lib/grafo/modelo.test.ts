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
