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

test("GET exporta cada contrato de SECOP con sus nombres y pesos, sin aceptar otro espacio", async () => {
  const cwd = process.cwd();
  try {
    process.chdir(join(import.meta.dir, "../../../.."));
    const datos = await instantanea();
    if (!datos) throw new Error("Falta el corte");
    const respuesta = await ruta.GET(new Request(`${url}?workspace=otro`));
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("cache-control")).toBe("no-store");
    expect(respuesta.headers.get("content-disposition")).toBe(
      'attachment; filename="control-vivo-secop-ocds.json"',
    );
    const texto = await respuesta.text();
    expect(/\bdemo(?:stración)?\b|pn-\d{4}/i.test(texto)).toBe(false);
    const json = JSON.parse(texto);
    expect(json.uri).toBe(url);
    const validator = new Validator();
    validator.addSchema(entrega);
    expect(
      validator.validate(json, paquete).errors.map((e) => e.stack),
    ).toEqual([]);
    expect(json.releases).toHaveLength(datos.contratos.length);
    for (const [i, c] of datos.contratos.entries()) {
      const r = json.releases[i];
      expect(r.buyer.name).toBe(c.entidad.nombre);
      expect(r.awards[0].suppliers[0].name).toBe(
        c.proveedor.nombre ?? undefined,
      );
      expect(r.parties[1].name).toBe(c.proveedor.nombre ?? undefined);
      expect(r.contracts[0].id).toBe(c.id);
      expect(String(r.contracts[0].value.amount)).toBe(c.valorCop);
    }
  } finally {
    process.chdir(cwd);
  }
}, 30000);

test("Next.js devuelve 405 para POST en la ruta de descarga", async () => {
  const { POST } = autoImplementMethods(ruta);
  const respuesta = await POST(new NextRequest(url, { method: "POST" }), {});
  expect(respuesta).toMatchObject({ status: 405 });
});
