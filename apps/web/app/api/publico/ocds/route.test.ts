import { expect, test } from "bun:test";
import { join } from "node:path";
import { Validator } from "jsonschema";
import { autoImplementMethods } from "next/dist/server/route-modules/app-route/helpers/auto-implement-methods";
import { NextRequest } from "next/server";
import { instantanea } from "@/lib/atlas/instantanea";
import paquete from "../../../../../../packages/kernel/src/lecturas/tests/fixtures/ocds/release-package-schema.json";
import entrega from "../../../../../../packages/kernel/src/lecturas/tests/fixtures/ocds/release-schema.json";
import * as ruta from "./route";

const url = "https://example.org/api/publico/ocds";

test("GET exporta cada contrato de SECOP con IDs estables por parte y sin documentos personales", async () => {
  const cwd = process.cwd();
  try {
    process.chdir(join(import.meta.dir, "../../../.."));
    const datos = await instantanea();
    if (!datos) throw new Error("Falta el corte");
    const respuesta = await ruta.GET(new Request(`${url}?workspace=otro`));
    const repetida = await ruta.GET(new Request(`${url}?workspace=otro`));
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("cache-control")).toBe("no-store");
    expect(respuesta.headers.get("content-disposition")).toBe(
      'attachment; filename="control-vivo-secop-ocds.json"',
    );
    const texto = await respuesta.text();
    expect(await repetida.text()).toBe(texto);
    expect(/\bdemo(?:stración)?\b|pn-\d{4}/i.test(texto)).toBe(false);
    const json = JSON.parse(texto);
    expect(json.uri).toBe(url);
    const validator = new Validator();
    validator.addSchema(entrega);
    expect(
      validator.validate(json, paquete).errors.map((e) => e.stack),
    ).toEqual([]);
    expect(json.releases).toHaveLength(datos.contratos.length);

    const nitsVerificados = new Set(datos.proveedores.map((p) => p.nit));
    const entidades = new Map<string, string>();
    const juridicas = new Map<string, string>();
    const partesNoVerificadas = new Set<string>();

    for (const [i, c] of datos.contratos.entries()) {
      const r = json.releases[i];
      expect(r.buyer.name).toBe(c.entidad.nombre);
      expect(r.buyer.id).toBe(`CO-NIT-${c.entidad.nit}`);
      entidades.set(c.entidad.nit, r.buyer.id);

      const proveedorRef = r.awards[0].suppliers[0];
      expect(proveedorRef.name).toBe(c.proveedor.nombre ?? undefined);
      if (
        c.proveedor.tipo === "juridica" &&
        c.proveedor.clasificacion === undefined &&
        nitsVerificados.has(c.proveedor.id)
      ) {
        expect(proveedorRef.id).toBe(`CO-NIT-${c.proveedor.id}`);
        expect(r.parties[1].identifier).toEqual({
          scheme: "CO-NIT",
          id: c.proveedor.id,
        });
        juridicas.set(c.proveedor.id, proveedorRef.id);
      } else {
        expect(proveedorRef.id).toBe(`CO-PARTE-${c.id}`);
        expect(r.parties[1].identifier).toBeUndefined();
        expect(c.proveedor.id).toMatch(/^persona-[1-9]\d*$/);
        expect(proveedorRef.id).not.toContain(c.proveedor.id);
        partesNoVerificadas.add(proveedorRef.id);
      }

      const idsEntrega = r.parties.map((p: { id: string }) => p.id);
      expect(new Set(idsEntrega).size).toBe(idsEntrega.length);
      expect(r.parties[1].name).toBe(c.proveedor.nombre ?? undefined);
      expect(r.contracts[0].id).toBe(c.id);
      expect(String(r.contracts[0].value.amount)).toBe(c.valorCop);
    }

    expect(new Set(entidades.values()).size).toBe(entidades.size);
    expect(new Set(juridicas.values()).size).toBe(juridicas.size);
    const totalNoVerificadas = datos.contratos.filter(
      (c) =>
        !(
          c.proveedor.tipo === "juridica" &&
          c.proveedor.clasificacion === undefined &&
          nitsVerificados.has(c.proveedor.id)
        ),
    ).length;
    expect(partesNoVerificadas.size).toBe(totalNoVerificadas);
    expect(entidades.size).toBeLessThan(datos.contratos.length);
  } finally {
    process.chdir(cwd);
  }
}, 30000);

test("Next.js devuelve 405 para POST en la ruta de descarga", async () => {
  const { POST } = autoImplementMethods(ruta);
  const respuesta = await POST(new NextRequest(url, { method: "POST" }), {});
  expect(respuesta).toMatchObject({ status: 405 });
});

test("la descarga de Vista reserva a las personas y omite el objeto de texto libre", async () => {
  const cwd = process.cwd();
  try {
    process.chdir(join(import.meta.dir, "../../../.."));
    const datos = await instantanea();
    if (!datos) throw Error("Falta el corte");
    const c = datos.contratos.find(
      (fila) => fila.proveedor.tipo === "natural" && fila.proveedor.nombre,
    );
    if (!c?.proveedor.nombre)
      throw Error("Falta un contrato de persona natural");
    const respuesta = await ruta.GET(new Request(`${url}?reserva=personas`));
    expect(respuesta.status).toBe(200);
    const texto = await respuesta.text();
    expect(texto.includes(c.proveedor.nombre)).toBe(false);
    const paquete = JSON.parse(texto);
    expect(paquete.uri).toBe(`${url}?reserva=personas`);
    expect(paquete.releases).toHaveLength(datos.contratos.length);
    expect(
      paquete.releases.find(
        (r: { contracts: { id: string }[] }) => r.contracts[0].id === c.id,
      ).contracts[0],
    ).not.toHaveProperty("description");
  } finally {
    process.chdir(cwd);
  }
});
