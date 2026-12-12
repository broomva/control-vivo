import { expect, test } from "bun:test";
import { esPersonaJuridica, nombrePublicable } from "./privacidad";

test("la forma del documento: nueve dígitos que empiezan por 8 o 9", () => {
  expect(esPersonaJuridica("900123456-8")).toBe(true);
  expect(esPersonaJuridica("800.100.200-5")).toBe(true);
  expect(esPersonaJuridica("1020304050-1")).toBe(false);
  expect(esPersonaJuridica("")).toBe(false);
});

test("primero lo declarado, después el documento; en la duda, no", () => {
  const nit = "900700817-1";
  expect(nombrePublicable({ documento: nit })).toBe(true);
  expect(nombrePublicable({ documento: nit, tipoPersona: null })).toBe(true);
  expect(nombrePublicable({ documento: nit, tipoPersona: "juridica" })).toBe(
    true,
  );
  // Declarada natural: no, aunque el documento parezca de empresa.
  expect(nombrePublicable({ documento: nit, tipoPersona: "natural" })).toBe(
    false,
  );
  // Un valor desconocido no se interpreta: no.
  expect(nombrePublicable({ documento: nit, tipoPersona: "otra" })).toBe(false);
  // Declarada jurídica con documento de persona natural: no.
  expect(
    nombrePublicable({ documento: "79333444-1", tipoPersona: "juridica" }),
  ).toBe(false);
  expect(nombrePublicable({ documento: "sin documento" })).toBe(false);
});
