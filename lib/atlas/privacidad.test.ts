import { expect, test } from "bun:test";
import { muestra } from "./__fixtures__/sismo";
import { actorMesa, proveedorMesa } from "./datos";
import { proveedor as etiquetaProveedor } from "./sismo";

test("proveedor() distingue persona natural declarada de forma jurídica sin verificar", () => {
  const base = muestra.contratos[0];
  expect(
    etiquetaProveedor({
      ...base,
      proveedor: {
        tipo: "natural",
        id: "pn-0001",
        nombre: null,
        motivoAnonimizacion: "persona_natural",
      },
    }),
  ).toBe("Persona natural");
  expect(
    etiquetaProveedor({
      ...base,
      proveedor: {
        tipo: "natural",
        id: "pn-0002",
        nombre: null,
        motivoAnonimizacion: "forma_no_verificada",
      },
    }),
  ).toBe("Proveedor anonimizado (forma jurídica sin verificar)");
  expect(
    etiquetaProveedor({
      ...base,
      proveedor: { tipo: "natural", id: "pn-0003", nombre: null },
    }),
  ).toBe("Persona natural");
});

test("el Atlas usa la misma regla: solo una persona jurídica declarada tiene nombre", () => {
  const proveedor = (verificacion: unknown) =>
    proveedorMesa({
      proveedorId: "p1",
      razonSocial: "Nombre Persona Sintetica",
      verificacion,
    });
  expect(proveedor({ tipoPersona: "juridica" }).nombre).toBe(
    "Nombre Persona Sintetica",
  );
  for (const raro of [
    { tipoPersona: "natural" },
    { tipoPersona: 17 },
    { tipoPersona: {} },
    { tipoPersona: [] },
    { tipoPersona: null },
    {},
    null,
  ]) {
    expect([raro, proveedor(raro)]).toEqual([
      raro,
      { proveedorId: "p1", natural: true, nombre: "Personas naturales" },
    ]);
  }
  expect(
    actorMesa({ actorId: "a1", nombre: "Ana Sintetica", tipo: "privado" }),
  ).toEqual({ actorId: "a1", nombre: "Personas naturales" });
  expect(
    actorMesa({ actorId: "a2", nombre: "Fondo Sintetico", tipo: "publico" })
      .nombre,
  ).toBe("Fondo Sintetico");
});
