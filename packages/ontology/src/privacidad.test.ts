import { expect, test } from "bun:test";
import {
  contieneNumeroDocumento,
  esPersonaJuridica,
  esProveedorJuridicoVerificado,
  nombrePublicable,
  partePublica,
  TIPOS_ACTOR_PERSONA_JURIDICA,
} from "./privacidad";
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
    Object.assign([], { tipoPersona: "juridica" }),
    17,
  ]) {
    expect(
      esPersonaJuridica({
        clase: "proveedor",
        id: "p",
        nombre: "X",
        verificacion: raro,
      }),
    ).toBe(false);
    expect([raro, proveedor(raro)]).toEqual([raro, true]);
  }
});

test("M3: matriz completa 25 de 25 casos nombrados (tipoPersona × esPersonaJuridica), la clasificación no altera el nombre", () => {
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
      nombre: "02. juridica + esPersonaJuridica=false (contradicción)",
      verificacion: { tipoPersona: "juridica", esPersonaJuridica: false },
      esperado: false,
    },
    {
      nombre: '03. juridica + esPersonaJuridica="true" (no booleano)',
      verificacion: { tipoPersona: "juridica", esPersonaJuridica: "true" },
      esperado: false,
    },
    {
      nombre: "04. juridica + esPersonaJuridica=null (nulo)",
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
      nombre: "06. natural + esPersonaJuridica=true (contradicción)",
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

  expect(casos25).toHaveLength(25);
  for (const caso of casos25) {
    const registro = {
      clase: "proveedor" as const,
      id: "p-m3",
      nombre: "Empresa Sintética S.A.S.",
      verificacion: caso.verificacion,
    };
    expect([caso.nombre, esPersonaJuridica(registro)]).toEqual([
      caso.nombre,
      caso.esperado,
    ]);
    expect(partePublica(registro)).toEqual({
      id: registro.id,
      nombre: registro.nombre,
      publica: true,
    });
  }
  const contradictoria = { tipoPersona: "juridica", tipo: "natural" };
  expect(
    esPersonaJuridica({
      clase: "proveedor",
      id: "p",
      nombre: "X",
      verificacion: contradictoria,
    }),
  ).toBe(false);
  expect(proveedor(contradictoria)).toBe(true);
});

test("aportante: solo los tipos que solo pueden ser persona jurídica", () => {
  const aportante = (tipo: unknown) =>
    esPersonaJuridica({ clase: "aportante", id: "a", nombre: "X", tipo });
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

test("esPersonaJuridica rechaza marcadores contradictorios en tipoDocumento o clasificacion", () => {
  const evaluar = (verificacion: Record<string, unknown>) =>
    esPersonaJuridica({
      clase: "proveedor",
      id: "p-contrad",
      nombre: "Empresa Sintética S.A.S.",
      verificacion,
    });
  expect(evaluar({ tipoPersona: "juridica", tipoDocumento: "NIT" })).toBe(true);
  expect(
    evaluar({ tipoPersona: "juridica", clasificacion: "juridica_verificada" }),
  ).toBe(true);
  for (const verificacion of [
    { tipoPersona: "juridica", tipoDocumento: "CC" },
    { tipoPersona: "juridica", tipoDocumento: "CE" },
    { tipoPersona: "juridica", tipoDocumento: "TI" },
    { tipoPersona: "juridica", tipoDocumento: "" },
    { tipoPersona: "juridica", clasificacion: "declaraciones_contradictorias" },
    { tipoPersona: "juridica", clasificacion: "sin_declaracion_verificada" },
    { tipoPersona: "juridica", clasificacion: "persona_natural" },
    { tipoPersona: "juridica", clasificacion: null },
  ]) {
    expect([verificacion, evaluar(verificacion)]).toEqual([
      verificacion,
      false,
    ]);
  }
});

test("la inscripción SECOP acredita empresas sin tipo, nunca por el nombre o el documento solos", () => {
  for (const nombre of [
    "Acueducto Ficticio del Páramo S.A. E.S.P.",
    "Obras Ficticias del Valle S.A.S.",
    "Transportes Ficticios de la Sierra SAC",
  ]) {
    const registro = {
      clase: "proveedor" as const,
      id: "p",
      nombre,
      verificacion: { tipoPersona: null, tipoDocumento: "NIT" },
    };
    expect(esPersonaJuridica(registro)).toBe(false);
    expect(esPersonaJuridica({ ...registro, inscripcionSecop: true })).toBe(
      true,
    );
    for (const tipoDocumento of [
      "CC",
      "CÉDULA DE CIUDADANÍA",
      "CE",
      "PASAPORTE",
      "otro",
    ]) {
      expect(
        esPersonaJuridica({
          ...registro,
          inscripcionSecop: true,
          verificacion: { tipoPersona: "juridica", tipoDocumento },
        }),
      ).toBe(false);
    }
    expect(
      esPersonaJuridica({
        ...registro,
        inscripcionSecop: true,
        verificacion: { tipoPersona: "natural", tipoDocumento: "NIT" },
      }),
    ).toBe(false);
  }
});

test("un tipo de documento ausente no contradice la identidad jurídica acreditada", () => {
  for (const campo of ["tipoDocumento", "tipo_documento", "document_type"]) {
    for (const valor of [null, undefined]) {
      const registro = {
        clase: "proveedor" as const,
        id: "p",
        nombre: "Proveedor de prueba",
        verificacion: { [campo]: valor },
      };
      expect(esPersonaJuridica(registro)).toBe(false);
      expect(esPersonaJuridica({ ...registro, inscripcionSecop: true })).toBe(
        true,
      );
      expect(
        esPersonaJuridica({
          ...registro,
          verificacion: { [campo]: valor, tipoPersona: "juridica" },
        }),
      ).toBe(true);
    }
  }
});

test("contieneNumeroDocumento y nombrePublicable bloquean documentos en tabla y protegen montos y nombres legítimos", () => {
  const noPublicables = [
    "Cédula de ciudadanía (12.345.678)",
    "C.C. 12 345 678",
    "CC-12345678",
    "NIT 900.123.456-7",
    "١٢٣٤٥٦٧٨",
    "C.C. ١٢.٣٤٥.٦٧٨",
    "C.C. 00000000",
    "CC No. 00000000",
    "CC N° 00000000",
    "CC # 00000000",
    "Pasaporte AB000000",
    "secop-123456",
    "000.000.000",
  ];
  for (const nombre of noPublicables) {
    expect([nombre, contieneNumeroDocumento(nombre)]).toEqual([nombre, true]);
    expect([
      nombre,
      nombrePublicable({
        clase: "proveedor",
        id: "p-doc",
        nombre,
        verificacion: null,
      }),
    ]).toEqual([nombre, false]);
  }

  const publicables = [
    "Constructora 2020 SAS",
    "3M",
    "Comisión 2026",
    "Consorcio Calle 80",
    "Ana María López",
    "Aporte $ 12.345.678",
    "Fondo COP 50.000",
    "Fondo US$ 100.000",
    "Contrato 50.000 COP",
    "Contrato 50.000 pesos",
    "Obra 12.500 millones",
    "Contrato CO1.PCCNTR.10163039",
    "Proceso CO1.NTC.11157244",
  ];
  for (const nombre of publicables) {
    expect([nombre, contieneNumeroDocumento(nombre)]).toEqual([nombre, false]);
    expect([
      nombre,
      nombrePublicable({
        clase: "proveedor",
        id: "p-ok",
        nombre,
        verificacion: null,
      }),
    ]).toEqual([nombre, true]);
  }
});

test("esProveedorJuridicoVerificado exige al menos un marcador NIT y falla cerrado ante marcadores en raíz o anidados", () => {
  const rues = new Set(["900123456"]);
  // Verificado: marcador NIT explícito + RUES
  expect(
    esProveedorJuridicoVerificado(
      {
        id: "900123456",
        tipo: "juridica",
        tipoDocumento: "NIT",
        nombre: "Constructora 2020 SAS",
      },
      rues,
    ),
  ).toBe(true);
  expect(
    esProveedorJuridicoVerificado(
      {
        id: "900123456",
        tipo: "juridica",
        verificacion: { tipo_doc: "N.I.T." },
      },
      rues,
    ),
  ).toBe(true);

  // Sin ningún marcador de tipo de documento -> no verificado
  expect(
    esProveedorJuridicoVerificado(
      { id: "900123456", tipo: "juridica", nombre: "Constructora 2020 SAS" },
      rues,
    ),
  ).toBe(false);

  // document_type en raíz CC con NIT coincidente -> no verificado
  expect(
    esProveedorJuridicoVerificado(
      { id: "900123456", tipo: "juridica", document_type: "CC" },
      rues,
    ),
  ).toBe(false);

  // Marcador NIT anidado + document_type CC en raíz -> no verificado
  expect(
    esProveedorJuridicoVerificado(
      {
        id: "900123456",
        tipo: "juridica",
        document_type: "CC",
        verificacion: { tipoDocumento: "NIT" },
      },
      rues,
    ),
  ).toBe(false);

  // Marcador no-NIT a profundidad 2/3 -> no verificado
  expect(
    esProveedorJuridicoVerificado(
      {
        id: "900123456",
        tipo: "juridica",
        tipoDocumento: "NIT",
        verificacion: { fuente: { tipo_identificacion: "CE" } },
      },
      rues,
    ),
  ).toBe(false);
});

test("esProveedorJuridicoVerificado falla cerrado ante cualquier marcador negativo en raíz o anidado pese a pertenecer al registro", () => {
  const rues = new Set(["900123456"]);
  // Reproducción exacta del hallazgo: esPersonaJuridica: false en raíz
  expect(
    esProveedorJuridicoVerificado(
      {
        id: "900123456",
        tipo: "juridica",
        tipoDocumento: "NIT",
        esPersonaJuridica: false,
      },
      rues,
    ),
  ).toBe(false);

  // Marcadores negativos anidados y contradictorios en tipo / tipoPersona / clasificacion / tipoDocumento
  const contradictorios = [
    {
      id: "900123456",
      tipo: "juridica",
      tipoDocumento: "NIT",
      verificacion: { esPersonaJuridica: false },
    },
    {
      id: "900123456",
      tipo: "juridica",
      tipoDocumento: "NIT",
      verificacion: { fuente: { esPersonaJuridica: false } },
    },
    {
      id: "900123456",
      tipo: "juridica",
      tipoDocumento: "NIT",
      es_persona_juridica: false,
    },
    {
      id: "900123456",
      tipo: "natural",
      tipoDocumento: "NIT",
    },
    {
      id: "900123456",
      tipo: "juridica",
      tipoPersona: "natural",
      tipoDocumento: "NIT",
    },
    {
      id: "900123456",
      tipo: "juridica",
      tipoDocumento: "NIT",
      verificacion: { tipo: "natural" },
    },
    {
      id: "900123456",
      tipo: "juridica",
      tipoDocumento: "NIT",
      verificacion: { tipoPersona: "natural" },
    },
    {
      id: "900123456",
      tipo: "juridica",
      tipoDocumento: "CC",
    },
    {
      id: "900123456",
      tipo: "juridica",
      tipoDocumento: "NIT",
      verificacion: { fuente: { clasificacion: "no_verificada" } },
    },
  ];
  for (const registro of contradictorios) {
    expect([registro, esProveedorJuridicoVerificado(registro, rues)]).toEqual([
      registro,
      false,
    ]);
  }

  // Sin contradicciones + miembro del registro -> verificado
  expect(
    esProveedorJuridicoVerificado(
      {
        id: "900123456",
        tipo: "juridica",
        tipoDocumento: "NIT",
      },
      rues,
    ),
  ).toBe(true);
});

test("contieneNumeroDocumento no permite que un monto absorba un documento posterior", () => {
  for (const texto of [
    "Aporte $ 100 (1098765432)",
    "Aporte $ 100 1098765432",
    "Pago COP 50000 - 1098765432",
  ]) {
    expect([texto, contieneNumeroDocumento(texto)]).toEqual([texto, true]);
    expect([
      texto,
      nombrePublicable({
        clase: "proveedor",
        id: "p-monto-doc",
        nombre: texto,
        verificacion: null,
      }),
    ]).toEqual([texto, false]);
  }
});

test("esProveedorJuridicoVerificado recorre profundidad arbitraria sin distinguir mayúsculas y falla cerrado si excede el tope de nodos", () => {
  const rues = new Set(["900123456"]);
  for (const registro of [
    {
      id: "900123456",
      tipo: "juridica",
      tipoDocumento: "NIT",
      verificacion: { fuentes: [{ detalle: { tipoDocumento: "CC" } }] },
    },
    {
      id: "900123456",
      tipo: "juridica",
      tipoDocumento: "NIT",
      TIPO: "natural",
    },
    {
      id: "900123456",
      tipo: "juridica",
      tipoDocumento: "NIT",
      CLASIFICACION: "persona_natural",
    },
  ]) {
    expect([registro, esProveedorJuridicoVerificado(registro, rues)]).toEqual([
      registro,
      false,
    ]);
  }

  // Tope de nodos excedido -> falla cerrado
  const gigante: Record<string, unknown> = {};
  for (let i = 0; i < 10_050; i++) gigante[`k${i}`] = { ok: true };
  expect(
    esProveedorJuridicoVerificado(
      {
        id: "900123456",
        tipo: "juridica",
        tipoDocumento: "NIT",
        verificacion: gigante,
      },
      rues,
    ),
  ).toBe(false);
});
