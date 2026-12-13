import { expect, test } from "bun:test";
import { Validator } from "jsonschema";
import type { ContratoSecop } from "@/lib/atlas/sismo";
import paquete from "../../../packages/kernel/src/lecturas/tests/fixtures/ocds/release-package-schema.json";
import entrega from "../../../packages/kernel/src/lecturas/tests/fixtures/ocds/release-schema.json";
import {
  construirPaqueteOcdsSecop,
  ESQUEMA_NIT,
  idParteOcdsHash,
  normalizarNitPublico,
  PREFIJO_HASH_PARTE,
} from "./ocds";

function contratoBase(parcial: Partial<ContratoSecop>): ContratoSecop {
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

function datosPrueba(contratos: ContratoSecop[]) {
  return {
    meta: { extraidoEn: "2026-10-31T12:00:00Z" },
    contratos,
  };
}

test("normalizarNitPublico extrae dígitos válidos y rechaza vacíos o texto no numérico", () => {
  expect(normalizarNitPublico("800.100.524")).toBe("800100524");
  expect(normalizarNitPublico("891480030-2")).toBe("8914800302");
  expect(normalizarNitPublico("secop-731496360")).toBeNull();
  expect(normalizarNitPublico("000000000")).toBeNull();
  expect(normalizarNitPublico("")).toBeNull();
  expect(normalizarNitPublico(undefined)).toBeNull();
});

test("asigna CO-NIT-<nit> a organizaciones con NIT y CO-HASH-<hex> sin exponer documentos de personas naturales", () => {
  const cedula = "1098765432";
  const datos = datosPrueba([
    contratoBase({
      id: "CO1.PCCNTR.100",
    }),
    contratoBase({
      id: "CO1.PCCNTR.101",
      proveedor: {
        id: cedula,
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
  ]);

  const construido = construirPaqueteOcdsSecop(
    datos,
    "https://control-vivo.example/api/publico/ocds",
  );
  const texto = JSON.stringify(construido);
  const validador = new Validator();
  validador.addSchema(entrega);
  expect(validador.validate(JSON.parse(texto), paquete).errors).toEqual([]);

  const [rJuridica, rNatural, rSinNit] = construido.releases;

  // Organizaciones con NIT: CO-NIT-<nit> e identifier en parties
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

  // Persona natural: hash determinista, nunca la cédula ni su id crudo
  expect(rNatural.awards[0].suppliers[0].id).toMatch(
    new RegExp(`^${PREFIJO_HASH_PARTE}-[a-f0-9]{16}$`),
  );
  expect(rNatural.parties[1].identifier).toBeUndefined();
  expect(texto).not.toContain(cedula);

  // Entidad con nitDisponible: false y proveedor "otro": hash determinista sin filtrar NIT oculto
  expect(rSinNit.buyer.id).toMatch(/^CO-HASH-[a-f0-9]{16}$/);
  expect(rSinNit.awards[0].suppliers[0].id).toMatch(/^CO-HASH-[a-f0-9]{16}$/);
  expect(texto).not.toContain("999888777");
  expect(texto).not.toContain("secop-702091075");
});

test("los identificadores son estables entre dos construcciones y únicos por parte", () => {
  const datos = datosPrueba([
    contratoBase({
      id: "CO1.PCCNTR.200",
      proveedor: { id: "1010101010", nombre: "PERSONA UNO", tipo: "natural" },
    }),
    contratoBase({
      id: "CO1.PCCNTR.201",
      proveedor: { id: "2020202020", nombre: "PERSONA DOS", tipo: "natural" },
    }),
    contratoBase({
      id: "CO1.PCCNTR.202",
      proveedor: { id: "1010101010", nombre: "PERSONA UNO", tipo: "natural" },
    }),
    // Misma organización en ambos roles: parties[] no debe duplicar su id
    contratoBase({
      id: "CO1.PCCNTR.203",
      proveedor: {
        id: "800100524",
        nombre: "ALCALDIA MUNICIPAL DE PRUEBA",
        tipo: "juridica",
      },
    }),
  ]);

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
  expect(idPersonaUnoA).toBe(idPersonaUnoB);
  expect(idPersonaUnoA).not.toBe(idPersonaDos);

  // Misma organización en buyer y supplier se combina en una sola entrada de parties
  const entregaMismaParte = primera.releases[3];
  expect(entregaMismaParte.parties).toHaveLength(1);
  expect(entregaMismaParte.parties[0].id).toBe("CO-NIT-800100524");
  expect(entregaMismaParte.parties[0].roles).toEqual(["buyer", "supplier"]);

  // Unicidad de parties[].id en toda entrega
  for (const r of primera.releases) {
    const ids = r.parties.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  }

  expect(idParteOcdsHash("supplier", "natural", "a")).not.toBe(
    idParteOcdsHash("supplier", "natural", "b"),
  );
});
