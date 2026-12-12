import { expect, test } from "bun:test";
import { actorMesa, proveedorMesa } from "./datos";

test("el Atlas usa el mismo clasificador: lo declarado natural no se nombra", () => {
  const proveedor = (tipoPersona?: string) =>
    proveedorMesa({
      proveedorId: "p1",
      nit: "900700817-1",
      razonSocial: "Nombre Persona Sintetica",
      verificacion: tipoPersona ? { tipoPersona } : {},
    });
  expect(proveedor("natural")).toEqual({
    proveedorId: "p1",
    natural: true,
    nombre: "Personas naturales",
  });
  expect(proveedor().nombre).toBe("Nombre Persona Sintetica");
  expect(
    actorMesa({ actorId: "a1", nombre: "Ana Sintetica", nit: "1020304050-1" }),
  ).toEqual({ actorId: "a1", nombre: "Personas naturales" });
  expect(
    actorMesa({ actorId: "a2", nombre: "Fondo Sintetico", nit: "800100200-5" })
      .nombre,
  ).toBe("Fondo Sintetico");
});
