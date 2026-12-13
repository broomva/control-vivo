import { expect, test } from "bun:test";
import { muestra } from "./__fixtures__/sismo";
import { actorMesa, proveedorMesa } from "./datos";
import { proveedor as etiquetaProveedor } from "./sismo";

test("proveedor() conserva el nombre sin depender de la clasificación", () => {
  const base = muestra.contratos[0];
  for (const clasificacion of [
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
          id: base.proveedor.id,
          nombre: base.proveedor.nombre,
          ...(clasificacion ? { clasificacion } : {}),
        },
      }),
    ).toBe(base.proveedor.nombre ?? "Sin nombre publicado");
  }
});

test("el Atlas usa la misma regla: cada parte conserva su nombre", () => {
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
      { proveedorId: "p1", nombre: "Nombre Persona Sintetica" },
    ]);
  }
  expect(
    actorMesa({ actorId: "a1", nombre: "Ana Sintetica", tipo: "privado" }),
  ).toEqual({ actorId: "a1", nombre: "Ana Sintetica" });
  expect(
    actorMesa({ actorId: "a2", nombre: "Fondo Sintetico", tipo: "publico" })
      .nombre,
  ).toBe("Fondo Sintetico");
});
