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
  PREFIJO_SECOP,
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
  expect(esIdentificadorDocumento("secop-731496360")).toBe(false);
  expect(esIdentificadorDocumento("")).toBe(false);
});

test("asigna CO-NIT solo a organizaciones verificadas y códigos opacos sin documentos a las demás partes", () => {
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

  // Persona natural y proveedor "otro" con código SECOP: código opaco, sin identifier
  expect(rNatural.awards[0].suppliers[0].id).toBe(`${PREFIJO_SECOP}-731496360`);
  expect(rNatural.parties[1].identifier).toBeUndefined();
  expect(rSinNit.awards[0].suppliers[0].id).toBe(`${PREFIJO_SECOP}-702091075`);
  expect(rSinNit.parties[1].identifier).toBeUndefined();

  // Entidad con nitDisponible: false: hash sobre DIVIPOLA + nombre público, sin filtrar NIT oculto
  expect(rSinNit.buyer.id).toMatch(
    new RegExp(`^${PREFIJO_ENTIDAD_OPACA}-[a-f0-9]{16}$`),
  );
  expect(texto).not.toContain("999888777");
  expect(idEntidadOpacaOcds("17001", "ENTIDAD A")).not.toBe(
    idEntidadOpacaOcds("17001", "ENTIDAD B"),
  );

  // Sin código SECOP: identificador opaco por contrato, nunca hash de un documento
  expect(rSinCodigo.awards[0].suppliers[0].id).toBe(
    `${PREFIJO_PARTE_CONTRATO}-CO1.PCCNTR.103`,
  );
});

test("rechaza entradas numéricas o con forma de documento y nunca produce un hash derivable de una cédula", () => {
  const cedula = "1098765432";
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
          .update(`${prefijo}${cedula}`)
          .digest("hex")
          .slice(0, 16)}`,
    ),
  );

  // Toda entrada numérica o con forma de documento en parte no jurídica se rechaza en la exportación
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

  // Los IDs emitidos para personas naturales con código SECOP o respaldo por contrato nunca coinciden con sha256(prefijo + dígitos)
  const valido = construirPaqueteOcdsSecop(
    datosPrueba([
      contratoBase({
        id: "CO1.PCCNTR.OPACO1",
        proveedor: {
          id: "secop-731496360",
          nombre: "MARIA PEREZ",
          tipo: "natural",
          clasificacion: "persona_natural",
        },
      }),
      contratoBase({
        id: "CO1.PCCNTR.OPACO2",
        proveedor: {
          id: "",
          nombre: "MARIA PEREZ",
          tipo: "natural",
          clasificacion: "persona_natural",
        },
      }),
    ]),
    "https://control-vivo.example/api/publico/ocds",
  );
  for (const r of valido.releases) {
    const idEmitido = r.awards[0].suppliers[0].id;
    expect(hashesPredecibles.has(idEmitido)).toBe(false);
    expect(idEmitido).not.toContain(cedula);
  }
});

test("exige esPersonaJuridica verificada y bloquea CO-NIT ante marcadores contradictorios o sin verificación", () => {
  // 1) Marcadores contradictorios con código opaco SECOP -> NO publica CO-NIT ni identifier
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
      ],
      ["900123456"],
    ),
    "https://control-vivo.example/api/publico/ocds",
  );
  for (const r of contradictorios.releases) {
    const sup = r.awards[0].suppliers[0];
    expect(sup.id).toMatch(/^CO-SECOP-[a-z0-9]+$/);
    expect(sup.id).not.toMatch(/^CO-NIT-/);
    expect(r.parties[1].identifier).toBeUndefined();
  }

  // 2) Contradictorio o no verificado con ID numérico -> NO publica CO-NIT y rechaza la exportación
  for (const proveedor of [
    // tipoPersona juridica + tipoDocumento CC con dígitos -> no NIT y rechazado
    {
      id: "900123456",
      nombre: "EMPRESA CON CC",
      tipo: "juridica" as const,
      tipoDocumento: "CC",
    },
    // tipoPersona juridica + verificacion.tipoDocumento CC
    {
      id: "900123456",
      nombre: "EMPRESA VERIFICACION CC",
      tipo: "juridica" as const,
      verificacion: { tipoPersona: "juridica", tipoDocumento: "CC" },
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
      contratoBase({
        id: "CO1.PCCNTR.202",
        proveedor: {
          id: "secop-700001",
          nombre: "PERSONA UNO",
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

  const idPersonaUnoA = primera.releases[0].awards[0].suppliers[0].id;
  const idPersonaDos = primera.releases[1].awards[0].suppliers[0].id;
  const idPersonaUnoB = primera.releases[2].awards[0].suppliers[0].id;
  expect(idPersonaUnoA).toBe(`${PREFIJO_SECOP}-700001`);
  expect(idPersonaUnoA).toBe(idPersonaUnoB);
  expect(idPersonaUnoA).not.toBe(idPersonaDos);

  const entregaMismaParte = primera.releases[3];
  expect(entregaMismaParte.parties).toHaveLength(1);
  expect(entregaMismaParte.parties[0].id).toBe("CO-NIT-800100524");
  expect(entregaMismaParte.parties[0].roles).toEqual(["buyer", "supplier"]);

  for (const r of primera.releases) {
    const ids = r.parties.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  }
});
