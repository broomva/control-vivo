import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { Validator } from "jsonschema";
import paquete from "../../../packages/kernel/src/lecturas/tests/fixtures/ocds/release-package-schema.json";
import entrega from "../../../packages/kernel/src/lecturas/tests/fixtures/ocds/release-schema.json";
import {
  type ContratoOcdsEntrada,
  codigoSecopOpaco,
  construirPaqueteOcdsSecop,
  ESQUEMA_NIT,
  esIdentificadorDocumento,
  idEntidadOpacaOcds,
  normalizarNitPublico,
  PREFIJO_ENTIDAD_OPACA,
  PREFIJO_PARTE_CONTRATO,
} from "./ocds";

function contratoBase(
  parcial: Partial<ContratoOcdsEntrada>,
): ContratoOcdsEntrada {
  return {
    id: "CO1.PCCNTR.1",
    firmadoEn: "2026-09-01",
    valorCop: "1000000",
    facturadoCop: "0",
    pagadoCop: "0",
    modalidad: "Contratación directa",
    tipoContrato: "Suministros",
    justificacion: "Urgencia manifiesta",
    objeto: "Suministro de raciones",
    unspsc: "V1.90101600",
    url: "https://community.secop.gov.co/Public/Tendering/OpportunityDetail/Index?noticeUID=1",
    entidad: {
      nombre: "ALCALDIA MUNICIPAL DE PRUEBA",
      nit: "800.100.524",
      orden: "Territorial",
      departamento: "RISARALDA",
      municipio: "PEREIRA",
      divipola: "66001",
    },
    proveedor: {
      id: "900.123.456",
      nombre: "PROVEEDOR JURIDICO S.A.S.",
      tipo: "juridica",
      tipoDocumento: "NIT",
    },
    fuentes: {
      pgn: "0",
      sgp: "0",
      sgr: "0",
      propios: "0",
      propiosTerritoriales: "1000000",
      credito: "0",
    },
    ...parcial,
  };
}

function datosPrueba(
  contratos: ContratoOcdsEntrada[],
  nitsVerificados: string[] = ["900123456"],
) {
  return {
    meta: { extraidoEn: "2026-10-31T12:00:00Z" },
    contratos,
    proveedores: nitsVerificados.map((nit) => ({ nit })),
  };
}

test("normalizarNitPublico, codigoSecopOpaco y esIdentificadorDocumento clasifican entradas correctamente", () => {
  expect(normalizarNitPublico("800.100.524")).toBe("800100524");
  expect(normalizarNitPublico("891480030-2")).toBe("8914800302");
  expect(normalizarNitPublico("secop-731496360")).toBeNull();
  expect(normalizarNitPublico("000000000")).toBeNull();
  expect(normalizarNitPublico("")).toBeNull();
  expect(normalizarNitPublico(undefined)).toBeNull();

  expect(codigoSecopOpaco("secop-731496360")).toBe("731496360");
  expect(codigoSecopOpaco("SECOP-abc123")).toBe("abc123");
  expect(codigoSecopOpaco("1098765432")).toBeNull();
  expect(codigoSecopOpaco("CC-1098765432")).toBeNull();
  expect(codigoSecopOpaco("secop-")).toBeNull();

  for (const doc of [
    "1098765432",
    "1.098.765.432",
    "900123456-8",
    "CC-1098765432",
    "CC 1098765432",
    "CE123456",
    "TI-99887766",
    "PPT 1234567",
    "PAS-991122",
    "NIT-900123456",
  ]) {
    expect([doc, esIdentificadorDocumento(doc)]).toEqual([doc, true]);
  }
  expect(esIdentificadorDocumento("Constructora 2020 SAS")).toBe(false);
  expect(esIdentificadorDocumento("Cédula de ciudadanía (12.345.678)")).toBe(
    true,
  );
  expect(esIdentificadorDocumento("١٢٣٤٥٦٧٨")).toBe(true);
  expect(esIdentificadorDocumento("")).toBe(false);
});

test("asigna CO-NIT solo a organizaciones verificadas y CO-PARTE-<contrato> a todo proveedor no verificado", () => {
  const datos = datosPrueba(
    [
      contratoBase({
        id: "CO1.PCCNTR.100",
      }),
      contratoBase({
        id: "CO1.PCCNTR.101",
        proveedor: {
          id: "secop-731496360",
          nombre: "MARIA PEREZ",
          tipo: "natural",
          clasificacion: "persona_natural",
        },
      }),
      contratoBase({
        id: "CO1.PCCNTR.102",
        entidad: {
          nombre: "ENTIDAD SIN NIT PUBLICO",
          nit: "999888777",
          nitDisponible: false,
          orden: "Territorial",
          departamento: "CALDAS",
          municipio: "MANIZALES",
          divipola: "17001",
        },
        proveedor: {
          id: "secop-702091075",
          nombre: "HOSPITAL SIN VERIFICACION",
          tipo: "otro",
          clasificacion: "sin_declaracion_verificada",
        },
      }),
      contratoBase({
        id: "CO1.PCCNTR.103",
        proveedor: {
          id: "",
          nombre: "PERSONA SIN CODIGO SECOP",
          tipo: "natural",
          clasificacion: "persona_natural",
        },
      }),
    ],
    ["900123456"],
  );

  const construido = construirPaqueteOcdsSecop(
    datos,
    "https://control-vivo.example/api/publico/ocds",
  );
  const texto = JSON.stringify(construido);
  const validador = new Validator();
  validador.addSchema(entrega);
  expect(validador.validate(JSON.parse(texto), paquete).errors).toEqual([]);

  const [rJuridica, rNatural, rSinNit, rSinCodigo] = construido.releases;

  // Organizaciones verificadas con NIT: CO-NIT-<nit> e identifier en parties
  expect(rJuridica.buyer.id).toBe(`${ESQUEMA_NIT}-800100524`);
  expect(rJuridica.parties[0].identifier).toEqual({
    scheme: ESQUEMA_NIT,
    id: "800100524",
  });
  expect(rJuridica.awards[0].suppliers[0].id).toBe(`${ESQUEMA_NIT}-900123456`);
  expect(rJuridica.parties[1].identifier).toEqual({
    scheme: ESQUEMA_NIT,
    id: "900123456",
  });

  // Misma entidad en dos contratos recibe el mismo ID
  expect(rNatural.buyer.id).toBe(rJuridica.buyer.id);

  // Todo proveedor no verificado usa CO-PARTE-<contrato>, nunca el código de proveedor SECOP
  expect(rNatural.awards[0].suppliers[0].id).toBe(
    `${PREFIJO_PARTE_CONTRATO}-CO1.PCCNTR.101`,
  );
  expect(rNatural.parties[1].identifier).toBeUndefined();
  expect(rSinNit.awards[0].suppliers[0].id).toBe(
    `${PREFIJO_PARTE_CONTRATO}-CO1.PCCNTR.102`,
  );
  expect(rSinNit.parties[1].identifier).toBeUndefined();
  expect(texto).not.toContain("731496360");
  expect(texto).not.toContain("702091075");

  // Entidad con nitDisponible: false: hash sobre DIVIPOLA + nombre público, sin filtrar NIT oculto
  expect(rSinNit.buyer.id).toMatch(
    new RegExp(`^${PREFIJO_ENTIDAD_OPACA}-[a-f0-9]{16}$`),
  );
  expect(texto).not.toContain("999888777");
  expect(idEntidadOpacaOcds("17001", "ENTIDAD A")).not.toBe(
    idEntidadOpacaOcds("17001", "ENTIDAD B"),
  );

  // Sin código SECOP: también CO-PARTE-<contrato>
  expect(rSinCodigo.awards[0].suppliers[0].id).toBe(
    `${PREFIJO_PARTE_CONTRATO}-CO1.PCCNTR.103`,
  );
});

test("si el código de proveedor SECOP coincide con los dígitos de una cédula, esos dígitos no aparecen en ninguna parte de la exportación", () => {
  const digitosDocumento = "1098765432";
  const prefijosPublicos = [
    "",
    "control-vivo:ocds:parte:v1|supplier|natural|",
    "CO-HASH-",
    "supplier:natural:",
  ];
  const hashesPredecibles = new Set(
    prefijosPublicos.map(
      (prefijo) =>
        `CO-HASH-${createHash("sha256")
          .update(`${prefijo}${digitosDocumento}`)
          .digest("hex")
          .slice(0, 16)}`,
    ),
  );

  const exportado = construirPaqueteOcdsSecop(
    datosPrueba([
      contratoBase({
        id: "CO1.PCCNTR.DOCSECOP",
        proveedor: {
          id: `secop-${digitosDocumento}`,
          nombre: "MARIA PEREZ",
          tipo: "natural",
          clasificacion: "persona_natural",
        },
      }),
    ]),
    "https://control-vivo.example/api/publico/ocds",
  );
  const texto = JSON.stringify(exportado);
  const idEmitido = exportado.releases[0].awards[0].suppliers[0].id;
  expect(idEmitido).toBe(`${PREFIJO_PARTE_CONTRATO}-CO1.PCCNTR.DOCSECOP`);
  expect(texto).not.toContain(digitosDocumento);
  expect(hashesPredecibles.has(idEmitido)).toBe(false);
});

test("rechaza entradas numéricas o con forma de documento en partes no verificadas", () => {
  const cedula = "1098765432";
  for (const entradaDocumento of [
    cedula,
    "1.098.765.432",
    `CC-${cedula}`,
    `CC ${cedula}`,
    "CE987654",
    "TI-99887766",
    "NIT-900123456",
  ]) {
    let errorCapturado: Error | undefined;
    try {
      construirPaqueteOcdsSecop(
        datosPrueba([
          contratoBase({
            id: "CO1.PCCNTR.DOC",
            proveedor: {
              id: entradaDocumento,
              nombre: "MARIA PEREZ",
              tipo: "natural",
              clasificacion: "persona_natural",
            },
          }),
        ]),
        "https://control-vivo.example/api/publico/ocds",
      );
    } catch (error) {
      errorCapturado = error as Error;
    }
    expect(errorCapturado).toBeInstanceOf(Error);
    expect(errorCapturado?.message).not.toContain(cedula);
    expect(errorCapturado?.message).not.toContain(entradaDocumento);
  }
});

test("exige esPersonaJuridica verificada y bloquea CO-NIT ante marcadores contradictorios en nivel superior o anidado", () => {
  // 1) Marcadores contradictorios con código prefijado -> NO publica CO-NIT ni identifier; emite CO-PARTE-<contrato>
  const contradictorios = construirPaqueteOcdsSecop(
    datosPrueba(
      [
        contratoBase({
          id: "CO1.PCCNTR.C1",
          proveedor: {
            id: "secop-707938619",
            nombre: "CONTRADICCION CLASIFICACION",
            tipo: "juridica",
            clasificacion: "declaraciones_contradictorias",
          },
        }),
        contratoBase({
          id: "CO1.PCCNTR.C2",
          proveedor: {
            id: "secop-702091075",
            nombre: "SIN VERIFICACION",
            tipo: "juridica",
            clasificacion: "sin_declaracion_verificada",
          },
        }),
        contratoBase({
          id: "CO1.PCCNTR.C3",
          proveedor: {
            id: "secop-710001090",
            nombre: "JURIDICA CON CC",
            tipo: "juridica",
            tipoDocumento: "CC",
          },
        }),
        // Nivel superior NIT + verificacion anidada CC -> falla cerrado, nunca publica CO-NIT
        contratoBase({
          id: "CO1.PCCNTR.C4",
          proveedor: {
            id: "secop-710001091",
            nombre: "NIT ARRIBA Y CC ANIDADO",
            tipo: "juridica",
            tipoDocumento: "NIT",
            verificacion: { tipoPersona: "juridica", tipoDocumento: "CC" },
          },
        }),
      ],
      ["900123456"],
    ),
    "https://control-vivo.example/api/publico/ocds",
  );
  for (const r of contradictorios.releases) {
    const sup = r.awards[0].suppliers[0];
    expect(sup.id).toBe(`${PREFIJO_PARTE_CONTRATO}-${r.contracts[0].id}`);
    expect(sup.id).not.toMatch(/^CO-NIT-/);
    expect(r.parties[1].identifier).toBeUndefined();
  }

  // 2) Contradictorio o no verificado con ID numérico (incluso presente en registro RUES) -> NO publica CO-NIT y rechaza
  for (const proveedor of [
    // Caso R85b: tipo juridica + top-level tipoDocumento NIT + nested verificacion.tipoDocumento CC + registro RUES
    {
      id: "900123456",
      nombre: "EMPRESA NIT ARRIBA CC ABAJO",
      tipo: "juridica" as const,
      tipoDocumento: "NIT",
      verificacion: { tipoPersona: "juridica", tipoDocumento: "CC" },
    },
    // Inverso: top-level CC + nested NIT + registro RUES
    {
      id: "900123456",
      nombre: "EMPRESA CC ARRIBA NIT ABAJO",
      tipo: "juridica" as const,
      tipoDocumento: "CC",
      verificacion: { tipoPersona: "juridica", tipoDocumento: "NIT" },
    },
    // Clasificación contradictoria anidada en verificacion + registro RUES
    {
      id: "900123456",
      nombre: "EMPRESA CLASIFICACION ANIDADA",
      tipo: "juridica" as const,
      verificacion: {
        tipoPersona: "juridica",
        clasificacion: "declaraciones_contradictorias",
      },
    },
    // tipoPersona juridica + tipoDocumento CC con dígitos
    {
      id: "900123456",
      nombre: "EMPRESA CON CC",
      tipo: "juridica" as const,
      tipoDocumento: "CC",
    },
    // tipoPersona juridica + esPersonaJuridica: false
    {
      id: "900123456",
      nombre: "EMPRESA CONTRADICTORIA",
      tipo: "juridica" as const,
      verificacion: { tipoPersona: "juridica", esPersonaJuridica: false },
    },
    // tipoPersona juridica + clasificacion contradictoria
    {
      id: "900123456",
      nombre: "EMPRESA CLASIFICACION CONTRADICTORIA",
      tipo: "juridica" as const,
      clasificacion: "declaraciones_contradictorias" as const,
    },
    // tipoPersona juridica pero ausente del registro RUES verificado (proveedores)
    {
      id: "901999888",
      nombre: "EMPRESA NO VERIFICADA EN RUES",
      tipo: "juridica" as const,
    },
  ]) {
    expect(() =>
      construirPaqueteOcdsSecop(
        datosPrueba(
          [contratoBase({ id: "CO1.PCCNTR.BAD", proveedor })],
          ["900123456"],
        ),
        "https://control-vivo.example/api/publico/ocds",
      ),
    ).toThrow(/Exportación OCDS rechazada/);
  }
});

test("los identificadores son estables entre dos construcciones y únicos por parte", () => {
  const datos = datosPrueba(
    [
      contratoBase({
        id: "CO1.PCCNTR.200",
        proveedor: {
          id: "secop-700001",
          nombre: "PERSONA UNO",
          tipo: "natural",
        },
      }),
      contratoBase({
        id: "CO1.PCCNTR.201",
        proveedor: {
          id: "secop-700002",
          nombre: "PERSONA DOS",
          tipo: "natural",
        },
      }),
      // Misma organización verificada en ambos roles: parties[] no debe duplicar su id
      contratoBase({
        id: "CO1.PCCNTR.203",
        proveedor: {
          id: "800100524",
          nombre: "ALCALDIA MUNICIPAL DE PRUEBA",
          tipo: "juridica",
          tipoDocumento: "NIT",
        },
      }),
    ],
    ["900123456", "800100524"],
  );

  const primera = construirPaqueteOcdsSecop(
    datos,
    "https://control-vivo.example/api/publico/ocds",
  );
  const segunda = construirPaqueteOcdsSecop(
    datos,
    "https://control-vivo.example/api/publico/ocds",
  );
  expect(JSON.stringify(primera)).toBe(JSON.stringify(segunda));

  const idUno = primera.releases[0].awards[0].suppliers[0].id;
  const idDos = primera.releases[1].awards[0].suppliers[0].id;
  expect(idUno).toBe(`${PREFIJO_PARTE_CONTRATO}-CO1.PCCNTR.200`);
  expect(idDos).toBe(`${PREFIJO_PARTE_CONTRATO}-CO1.PCCNTR.201`);
  expect(idUno).not.toBe(idDos);

  const entregaMismaParte = primera.releases[2];
  expect(entregaMismaParte.parties).toHaveLength(1);
  expect(entregaMismaParte.parties[0].id).toBe("CO-NIT-800100524");
  expect(entregaMismaParte.parties[0].roles).toEqual(["buyer", "supplier"]);

  for (const r of primera.releases) {
    const ids = r.parties.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  }
});

test("filtra nombres con forma de identificador o documento y conserva nombres publicados de SECOP", () => {
  const identificadoresComoNombre = [
    "secop-123456",
    "CC 1098765432",
    "CC-1098765432",
    "CE 987654",
    "TI-99887766",
    "NIT 900123456-8",
    "PA 1234567",
    "1098765432",
  ];
  const contratos = [
    ...identificadoresComoNombre.map((nombre, i) =>
      contratoBase({
        id: `CO1.PCCNTR.NOM${i}`,
        proveedor: {
          id: `persona-${i + 1}`,
          nombre,
          tipo: "natural",
          clasificacion: "persona_natural",
        },
      }),
    ),
    contratoBase({
      id: "CO1.PCCNTR.NOMREAL",
      proveedor: {
        id: "persona-99",
        nombre: "PAOLA ANDREA GOMEZ",
        tipo: "natural",
        clasificacion: "persona_natural",
      },
    }),
  ];
  const paquete = construirPaqueteOcdsSecop(
    datosPrueba(contratos),
    "https://control-vivo.example/api/publico/ocds",
  );
  const texto = JSON.stringify(paquete);
  for (let i = 0; i < identificadoresComoNombre.length; i++) {
    const r = paquete.releases[i];
    expect(r.awards[0].suppliers[0].name).toBe("Persona natural");
    expect(r.parties[1].name).toBe("Persona natural");
    expect(texto).not.toContain(identificadoresComoNombre[i]);
  }
  const real = paquete.releases[identificadoresComoNombre.length];
  expect(real.awards[0].suppliers[0].name).toBe("PAOLA ANDREA GOMEZ");
  expect(real.parties[1].name).toBe("PAOLA ANDREA GOMEZ");
});

test("falla cerrado cuando proveedor.verificacion no es nulo ni un objeto plano", () => {
  const malformados: unknown[] = [
    "juridica",
    true,
    false,
    123,
    [],
    ["juridica"],
    new Date("2026-01-01"),
  ];
  for (const [i, verificacion] of malformados.entries()) {
    // Con NIT presente en RUES -> nunca publica CO-NIT, falla cerrado y rechaza exportación
    expect(() =>
      construirPaqueteOcdsSecop(
        datosPrueba(
          [
            contratoBase({
              id: `CO1.PCCNTR.MAL${i}`,
              proveedor: {
                id: "900123456",
                nombre: "EMPRESA VERIFICACION MALFORMADA",
                tipo: "juridica",
                tipoDocumento: "NIT",
                verificacion,
              },
            }),
          ],
          ["900123456"],
        ),
        "https://control-vivo.example/api/publico/ocds",
      ),
    ).toThrow(/Exportación OCDS rechazada/);

    // Con ID opaco -> emite CO-PARTE-<contrato>, nunca CO-NIT ni identifier
    const salida = construirPaqueteOcdsSecop(
      datosPrueba(
        [
          contratoBase({
            id: `CO1.PCCNTR.MALOP${i}`,
            proveedor: {
              id: `persona-${i + 1}`,
              nombre: "EMPRESA VERIFICACION MALFORMADA",
              tipo: "juridica",
              verificacion,
            },
          }),
        ],
        ["900123456"],
      ),
      "https://control-vivo.example/api/publico/ocds",
    );
    expect(salida.releases[0].awards[0].suppliers[0].id).toBe(
      `${PREFIJO_PARTE_CONTRATO}-CO1.PCCNTR.MALOP${i}`,
    );
    expect(salida.releases[0].parties[1].identifier).toBeUndefined();
  }
});

test("rechaza CO-NIT ante document_type CC en raíz aunque exista un NIT anidado", () => {
  for (const proveedor of [
    {
      tipo: "juridica" as const,
      id: "900123456",
      nombre: "CONSTRUCTORA 2020 SAS",
      document_type: "CC",
    },
    {
      tipo: "juridica" as const,
      id: "900123456",
      nombre: "CONSTRUCTORA 2020 SAS",
      document_type: "CC",
      verificacion: { tipoDocumento: "NIT" },
    },
  ]) {
    expect(() =>
      construirPaqueteOcdsSecop(
        datosPrueba(
          [contratoBase({ id: "CO1.PCCNTR.DOCTOP", proveedor })],
          ["900123456"],
        ),
        "https://control-vivo.example/api/publico/ocds",
      ),
    ).toThrow(/Exportación OCDS rechazada/);
  }
});
