import { expect, test } from "bun:test";
import { actorMesa, proveedorMesa } from "./datos";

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
