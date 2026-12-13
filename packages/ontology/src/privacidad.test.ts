import { expect, test } from "bun:test";
import {
  ETIQUETA_PERSONAS_NATURALES,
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
    { tipoPersona: "juridica " },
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

test("M3: matriz completa 25 de 25 casos nombrados (tipoPersona × esPersonaJuridica), contradicciones enmascaradas", () => {
  const casos25: ReadonlyArray<{
    nombre: string;
    verificacion: Record<string, unknown>;
    esperado: boolean;
  }> = [
    // Fila 1: tipoPersona = "juridica"
    {
      nombre: "01. juridica + esPersonaJuridica=true (consistente)",
      verificacion: { tipoPersona: "juridica", esPersonaJuridica: true },
      esperado: true,
    },
    {
      nombre:
        "02. juridica + esPersonaJuridica=false (contradicción enmascarada)",
      verificacion: { tipoPersona: "juridica", esPersonaJuridica: false },
      esperado: false,
    },
    {
      nombre:
        '03. juridica + esPersonaJuridica="true" (no booleano enmascarado)',
      verificacion: { tipoPersona: "juridica", esPersonaJuridica: "true" },
      esperado: false,
    },
    {
      nombre: "04. juridica + esPersonaJuridica=null (nulo enmascarado)",
      verificacion: { tipoPersona: "juridica", esPersonaJuridica: null },
      esperado: false,
    },
    {
      nombre:
        "05. juridica + esPersonaJuridica=ausente (declaración única válida)",
      verificacion: { tipoPersona: "juridica" },
      esperado: true,
    },

    // Fila 2: tipoPersona = "natural"
    {
      nombre:
        "06. natural + esPersonaJuridica=true (contradicción enmascarada)",
      verificacion: { tipoPersona: "natural", esPersonaJuridica: true },
      esperado: false,
    },
    {
      nombre: "07. natural + esPersonaJuridica=false",
      verificacion: { tipoPersona: "natural", esPersonaJuridica: false },
      esperado: false,
    },
    {
      nombre: '08. natural + esPersonaJuridica="true"',
      verificacion: { tipoPersona: "natural", esPersonaJuridica: "true" },
      esperado: false,
    },
    {
      nombre: "09. natural + esPersonaJuridica=null",
      verificacion: { tipoPersona: "natural", esPersonaJuridica: null },
      esperado: false,
    },
    {
      nombre: "10. natural + esPersonaJuridica=ausente",
      verificacion: { tipoPersona: "natural" },
      esperado: false,
    },

    // Fila 3: tipoPersona = "JURIDICA" (mayúsculas no canónicas)
    {
      nombre: "11. JURIDICA + esPersonaJuridica=true",
      verificacion: { tipoPersona: "JURIDICA", esPersonaJuridica: true },
      esperado: false,
    },
    {
      nombre: "12. JURIDICA + esPersonaJuridica=false",
      verificacion: { tipoPersona: "JURIDICA", esPersonaJuridica: false },
      esperado: false,
    },
    {
      nombre: '13. JURIDICA + esPersonaJuridica="true"',
      verificacion: { tipoPersona: "JURIDICA", esPersonaJuridica: "true" },
      esperado: false,
    },
    {
      nombre: "14. JURIDICA + esPersonaJuridica=null",
      verificacion: { tipoPersona: "JURIDICA", esPersonaJuridica: null },
      esperado: false,
    },
    {
      nombre: "15. JURIDICA + esPersonaJuridica=ausente",
      verificacion: { tipoPersona: "JURIDICA" },
      esperado: false,
    },

    // Fila 4: tipoPersona = null
    {
      nombre: "16. null + esPersonaJuridica=true",
      verificacion: { tipoPersona: null, esPersonaJuridica: true },
      esperado: false,
    },
    {
      nombre: "17. null + esPersonaJuridica=false",
      verificacion: { tipoPersona: null, esPersonaJuridica: false },
      esperado: false,
    },
    {
      nombre: '18. null + esPersonaJuridica="true"',
      verificacion: { tipoPersona: null, esPersonaJuridica: "true" },
      esperado: false,
    },
    {
      nombre: "19. null + esPersonaJuridica=null",
      verificacion: { tipoPersona: null, esPersonaJuridica: null },
      esperado: false,
    },
    {
      nombre: "20. null + esPersonaJuridica=ausente",
      verificacion: { tipoPersona: null },
      esperado: false,
    },

    // Fila 5: tipoPersona ausente
    {
      nombre: "21. ausente + esPersonaJuridica=true (sin tipoPersona canónico)",
      verificacion: { esPersonaJuridica: true },
      esperado: false,
    },
    {
      nombre: "22. ausente + esPersonaJuridica=false",
      verificacion: { esPersonaJuridica: false },
      esperado: false,
    },
    {
      nombre: '23. ausente + esPersonaJuridica="true"',
      verificacion: { esPersonaJuridica: "true" },
      esperado: false,
    },
    {
      nombre: "24. ausente + esPersonaJuridica=null",
      verificacion: { esPersonaJuridica: null },
      esperado: false,
    },
    {
      nombre: "25. ausente + esPersonaJuridica=ausente (objeto vacío)",
      verificacion: {},
      esperado: false,
    },
  ];

  console.info(
    `[M3 privacy matrix] ${casos25.length} of 25 named cases (5 tipoPersona x 5 esPersonaJuridica)`,
  );
  expect(casos25).toHaveLength(25);

  for (const caso of casos25) {
    const res = partePublica({
      clase: "proveedor",
      id: "p-m3",
      nombre: "Empresa Sintética S.A.S.",
      verificacion: caso.verificacion,
    });
    expect([caso.nombre, res.publica]).toEqual([caso.nombre, caso.esperado]);
    expect([caso.nombre, res.nombre]).toEqual([
      caso.nombre,
      caso.esperado ? "Empresa Sintética S.A.S." : ETIQUETA_PERSONAS_NATURALES,
    ]);
  }

  // Contradicción entre tipoPersona y tipo auxiliar también se enmascara
  expect(proveedor({ tipoPersona: "juridica", tipo: "natural" })).toBe(false);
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
