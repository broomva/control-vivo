import { expect, test } from "bun:test";
import { muestra } from "./__fixtures__/sismo";
import { actorMesa, proveedorMesa } from "./datos";
import { proveedor as etiquetaProveedor } from "./sismo";

test("proveedor() usa una sola etiqueta neutra para todo proveedor anonimizado", () => {
  const base = muestra.contratos[0];
  for (const motivoAnonimizacion of [
    "persona_natural",
    "declaraciones_contradictorias",
    "sin_declaracion_verificada",
    undefined,
  ] as const) {
    expect(
      etiquetaProveedor({
        ...base,
        proveedor: {
          tipo: "natural",
          id: "pn-0001",
          nombre: null,
          ...(motivoAnonimizacion ? { motivoAnonimizacion } : {}),
        },
      }),
    ).toBe("Proveedor anonimizado");
  }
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
