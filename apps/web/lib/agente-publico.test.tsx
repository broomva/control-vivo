import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { VistaSecop } from "@/components/vista/secop";
import { catalogoAgente, cuerpoDeTraza, responderAgente } from "./agente";
import { soloSecop } from "./agente-publico";
import { instantanea } from "./atlas/instantanea";
import { WORKSPACE_DEMO } from "./sesion";

const cwd = process.cwd();
beforeAll(() => process.chdir(resolve(import.meta.dir, "..")));
afterAll(() => process.chdir(cwd));
const marcas =
  /\bdemo(?:stración)?\b|pn-\d{4}|Proveedor anonimizado|Personas naturales/i;

test("soloSecop excluye el espacio sembrado aunque exista", async () => {
  expect(await soloSecop(WORKSPACE_DEMO, async () => true)).toBe(true);
});

test("soloSecop excluye un UUID sin espacio", async () => {
  expect(await soloSecop(randomUUID(), async () => false)).toBe(true);
});

test("soloSecop se limita a SECOP si falla la consulta", async () => {
  expect(
    await soloSecop(randomUUID(), async () => {
      throw new Error("Consulta no disponible");
    }),
  ).toBe(true);
});

test("soloSecop permite el espacio operativo existente", async () => {
  const id = randomUUID();
  expect(await soloSecop(id, async (espacio) => espacio === id)).toBe(false);
});

test("la vista pública conserva las facturas de SECOP y reserva los nombres de personas", async () => {
  const corte = await instantanea();
  if (!corte) throw new Error("Falta SECOP");
  const html = renderToStaticMarkup(await VistaSecop());
  expect(marcas.test(html)).toBe(false);
  expect(html).toContain("Facturas en SECOP");
  expect(html).toContain("/api/publico/ocds");
  const natural = corte.contratos
    .slice(0, 20)
    .find((c) => c.proveedor.tipo === "natural");
  if (!natural?.proveedor.nombre)
    throw Error("Falta un contrato de persona natural");
  expect(html.includes(natural.proveedor.nombre)).toBe(false);
});

test("sin espacio operativo el catálogo y las respuestas se limitan a SECOP", async () => {
  const atlas = await instantanea();
  if (!atlas) throw new Error("Falta SECOP");
  const ctx = { urlBase: "https://example.org", atlas: async () => atlas };
  const nombre = atlas.contratos.find((c) => c.proveedor.tipo === "natural")
    ?.proveedor.nombre;
  if (!nombre) throw new Error("Falta nombre de SECOP");
  for (const workspaceId of [WORKSPACE_DEMO, ""]) {
    const entrada = { workspaceId, rol: "coordinador" as const };
    const cat = await catalogoAgente(ctx, entrada);
    expect(cat.intenciones.map((i) => i.id)).toEqual([
      "ayuda",
      "contratos_sismo",
      "municipio",
      "proveedor",
      "fuera_de_alcance",
    ]);
    expect(marcas.test(JSON.stringify(cat))).toBe(false);
    for (const intencion of [
      "resumen",
      "alertas",
      "mis_pendientes",
      "rubro_estado",
      "metrica",
      "rubro",
      "contratos_sismo",
      "municipio",
      "proveedor",
    ]) {
      const parametros =
        intencion === "proveedor"
          ? { consulta: nombre.slice(0, 40) }
          : intencion === "municipio"
            ? { municipio: atlas.territorio[0].divipola }
            : {};
      const r = await responderAgente(ctx, {
        ...entrada,
        plan: { intencion, parametros },
      });
      expect(r.intencionEfectiva).toBe(
        cat.intenciones.some((i) => i.id === intencion) ? intencion : "ayuda",
      );
      expect(r.version).toBe(cat.version);
      expect(marcas.test(r.cuerpo)).toBe(false);
      expect(cuerpoDeTraza(r.segmentos, r.hechos)).toBe(r.cuerpo);
      if (intencion === "proveedor") expect(r.cuerpo).toContain(nombre);
    }
  }
});

test("el público consulta el resumen SECOP incluso con UUID operativo", async () => {
  const ctx = { urlBase: "https://example.org", atlas: instantanea };
  const entrada = { workspaceId: randomUUID(), rol: "publico" as const };
  const respuesta = await responderAgente(ctx, {
    ...entrada,
    plan: { intencion: "resumen", parametros: {} },
  });
  expect(respuesta.intencionEfectiva).toBe("resumen");
  expect(respuesta.cuerpo).toContain("SECOP");
  expect(respuesta.cuerpo).not.toContain("/mesa");
});
