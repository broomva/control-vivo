import { expect, test } from "bun:test";
import { nombrePublicable, partePublica } from "./privacidad";
import { TIPOS_ACTOR } from "./tablero";

const proveedor = (verificacion: unknown) =>
  nombrePublicable({ clase: "proveedor", id: "p", nombre: "X", verificacion });
const aportante = (tipo: unknown) =>
  nombrePublicable({ clase: "aportante", id: "a", nombre: "X", tipo });

test("proveedor: la verificación no cambia la publicación del nombre", () => {
  expect(proveedor({ tipoPersona: "juridica" })).toBe(true);
  for (const raro of [
    { tipoPersona: "natural" },
    { tipoPersona: "JURIDICA" },
    { tipoPersona: " juridica" },
    { tipoPersona: 17 },
    { tipoPersona: {} },
    { tipoPersona: [] },
    { tipoPersona: null },
    {},
    null,
    undefined,
    "juridica",
    ["juridica"],
    17,
  ]) {
    expect([raro, proveedor(raro)]).toEqual([raro, true]);
  }
});

test("aportante: el tipo no cambia el nombre", () => {
  for (const tipo of [...TIPOS_ACTOR, null, undefined, 17, {}, []])
    expect(aportante(tipo)).toBe(true);
});

test("partePublica no devuelve un documento ni un campo vacío como nombre", () => {
  for (const nombre of ["", "  ", "123", "1.2-3 4.5-6"]) {
    const parte = partePublica({
      clase: "proveedor",
      id: "p",
      nombre,
      verificacion: null,
    });
    expect(parte).toEqual({ id: "p", nombre: "", publica: false });
  }
  expect(aportante("publico")).toBe(true);
  expect(
    partePublica({ clase: "aportante", id: "a", nombre: "3M", tipo: "privado" })
      .nombre,
  ).toBe("3M");
});

test("partePublica conserva el nombre literal", () => {
  const nombre = " Ana  Sintética ";
  expect(
    partePublica({
      clase: "proveedor",
      id: "p",
      nombre,
      verificacion: { tipoPersona: "natural" },
    }),
  ).toEqual({ id: "p", nombre, publica: true });
  expect(
    partePublica({
      clase: "aportante",
      id: "a",
      nombre: "Ana Sintética",
      tipo: "privado",
    }),
  ).toEqual({ id: "a", nombre: "Ana Sintética", publica: true });
  expect(
    partePublica({
      clase: "proveedor",
      id: "p",
      nombre: "Empresa Sintética S.A.S.",
      verificacion: { tipoPersona: "juridica" },
    }),
  ).toEqual({ id: "p", nombre: "Empresa Sintética S.A.S.", publica: true });
});
