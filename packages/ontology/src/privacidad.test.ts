import { expect, test } from "bun:test";
import {
  nombrePublicable,
  partePublica,
  TIPOS_ACTOR_PERSONA_JURIDICA,
} from "./privacidad";
import { TIPOS_ACTOR } from "./tablero";

const proveedor = (verificacion: unknown) =>
  nombrePublicable({ clase: "proveedor", id: "p", nombre: "X", verificacion });
const aportante = (tipo: unknown) =>
  nombrePublicable({ clase: "aportante", id: "a", nombre: "X", tipo });

test('proveedor: solo tipoPersona exactamente "juridica" publica el nombre', () => {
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
    expect([raro, proveedor(raro)]).toEqual([raro, false]);
  }
});

test("aportante: solo los tipos que solo pueden ser persona jurídica", () => {
  expect([...TIPOS_ACTOR_PERSONA_JURIDICA]).toEqual([
    "publico",
    "ong",
    "cooperante",
  ]);
  for (const tipo of TIPOS_ACTOR) {
    expect([tipo, aportante(tipo)]).toEqual([
      tipo,
      (TIPOS_ACTOR_PERSONA_JURIDICA as readonly string[]).includes(tipo),
    ]);
  }
  expect(aportante("privado")).toBe(false);
  for (const raro of [null, undefined, 17, {}, [], "PUBLICO", "otro"]) {
    expect([raro, aportante(raro)]).toEqual([raro, false]);
  }
});

test("partePublica entrega el nombre ya anonimizado", () => {
  expect(
    partePublica({
      clase: "aportante",
      id: "a",
      nombre: "Ana Sintética",
      tipo: "privado",
    }),
  ).toEqual({ id: "a", nombre: "Personas naturales", publica: false });
  expect(
    partePublica({
      clase: "proveedor",
      id: "p",
      nombre: "Empresa Sintética S.A.S.",
      verificacion: { tipoPersona: "juridica" },
    }),
  ).toEqual({ id: "p", nombre: "Empresa Sintética S.A.S.", publica: true });
});
