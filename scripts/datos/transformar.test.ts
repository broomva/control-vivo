import { describe, expect, test } from "bun:test";
import {
  digitoVerificacionNit,
  esMunicipioValido,
} from "@control-vivo/ontology";
import {
  type ContratoCrudo,
  canonicalizarNitJuridico,
  construirInstantanea,
  esFechaCalendarioIso,
  esMenosDe12MesesAntes,
  esNitPersonaJuridica,
  evaluarDecisionIdentidad,
  exigirPrivacidadSalida,
  fechaRuesAIso,
  normalizarObjeto,
  pesosDesdeDecimal,
  type RegistroRuesCrudo,
  resolverDivipola,
  seleccionarRegistroRuesVigente,
  semanaIso,
  serializarDeterminista,
} from "./transformar";

// Todos los identificadores de este archivo son estrictamente sintéticos e inventados.
const NIT_EMPRESA_A = "900000010";
const DV_EMPRESA_A = digitoVerificacionNit(NIT_EMPRESA_A);
const NIT_EMPRESA_A_CON_DV = `${NIT_EMPRESA_A}${DV_EMPRESA_A}`;
const NIT_EMPRESA_A_DV_MALO = `${NIT_EMPRESA_A}${(DV_EMPRESA_A + 1) % 10}`;

const NIT_EMPRESA_B = "800000020";
const DV_EMPRESA_B = digitoVerificacionNit(NIT_EMPRESA_B);

const NIT_EMPRESA_C = "900000030";
const NIT_ENTIDAD_A = "890000001";
const NIT_ENTIDAD_B = "890000002";
const CEDULA_FICTICIA_10 = "1000000001";
const CEDULA_FICTICIA_8 = "90000001";

describe("pesosDesdeDecimal (solo cadenas decimales, sin flotantes)", () => {
  test("redondea a peso entero (mitad hacia arriba) incluyendo valores > Number.MAX_SAFE_INTEGER", () => {
    expect(pesosDesdeDecimal("1000.49")).toBe(1000n);
    expect(pesosDesdeDecimal("1000.50")).toBe(1001n);
    expect(pesosDesdeDecimal("237978857557.00")).toBe(237_978_857_557n);
    expect(pesosDesdeDecimal("0.5")).toBe(1n);
    expect(pesosDesdeDecimal("0.49999")).toBe(0n);
    expect(pesosDesdeDecimal(null)).toBe(0n);
    expect(pesosDesdeDecimal(undefined)).toBe(0n);
    expect(pesosDesdeDecimal("")).toBe(0n);

    // Por encima de Number.MAX_SAFE_INTEGER (9007199254740991) mantiene precisión exacta al peso
    expect(pesosDesdeDecimal("90071992547409931234.50")).toBe(
      90_071_992_547_409_931_235n,
    );
    expect(pesosDesdeDecimal("90071992547409931234.49")).toBe(
      90_071_992_547_409_931_234n,
    );
  });

  test("rechaza números JS y cadenas mal formadas o negativas (nunca los vuelve cero)", () => {
    expect(() => pesosDesdeDecimal(1000 as unknown as string)).toThrow(
      /cadena decimal/,
    );
    expect(() => pesosDesdeDecimal("-50")).toThrow(/inválido/);
    expect(() => pesosDesdeDecimal("abc")).toThrow(/inválido/);
    expect(() => pesosDesdeDecimal("1,000.00")).toThrow(/inválido/);
    expect(() => pesosDesdeDecimal("NaN")).toThrow(/inválido/);
    expect(() => pesosDesdeDecimal("1e12")).toThrow(/inválido/);
  });
});

describe("normalizarObjeto (negación por defecto en persona natural · Ley 1581)", () => {
  test("devuelve null SIEMPRE para persona natural (dirección, nombre, matrícula/documento puntuado)", () => {
    expect(
      normalizarObjeto(
        "Arrendamiento inmueble en Calle 12 # 34-56 Barrio Centro",
        true,
      ),
    ).toBeNull();
    expect(
      normalizarObjeto(
        "Prestación de servicios de Fulano Ficticio Pérez en apoyo logístico",
        true,
      ),
    ).toBeNull();
    expect(
      normalizarObjeto(
        "Contrato con matrícula inmobiliaria 290-12345 y C.C. 1.000.000.001",
        true,
      ),
    ).toBeNull();
    expect(
      normalizarObjeto("Apoyo técnico general en el municipio", true),
    ).toBeNull();
  });

  test("conserva el texto truncado a 280 caracteres para persona jurídica", () => {
    const largo = "A".repeat(350);
    const out = normalizarObjeto(largo, false);
    expect(out).not.toBeNull();
    expect(out?.length).toBeLessThanOrEqual(280);
    expect(
      normalizarObjeto("Obra civil código 20260810 en Pereira", false),
    ).toBe("Obra civil código 20260810 en Pereira");
  });
});

describe("canonicalizarNitJuridico (dígito de verificación DIAN obligatorio)", () => {
  test("acepta base 9, 10 dígitos con DV válido y base-DV; rechaza 10.º dígito inválido y cédulas", () => {
    const id9 = canonicalizarNitJuridico(NIT_EMPRESA_A);
    expect(id9?.base9).toBe(NIT_EMPRESA_A);
    expect(id9?.dv).toBe(DV_EMPRESA_A);

    const id10 = canonicalizarNitJuridico(NIT_EMPRESA_A_CON_DV);
    expect(id10?.base9).toBe(NIT_EMPRESA_A);

    const idGuion = canonicalizarNitJuridico(
      `${NIT_EMPRESA_A}-${DV_EMPRESA_A}`,
    );
    expect(idGuion?.base9).toBe(NIT_EMPRESA_A);

    // 10 dígitos iniciando en 8/9 con dígito de verificación incorrecto NO se recorta a ciegas
    expect(canonicalizarNitJuridico(NIT_EMPRESA_A_DV_MALO)).toBeNull();
    expect(esNitPersonaJuridica(NIT_EMPRESA_A_DV_MALO)).toBe(false);

    // dvExplicito contradictorio se rechaza
    expect(
      canonicalizarNitJuridico(NIT_EMPRESA_A, String((DV_EMPRESA_A + 1) % 10)),
    ).toBeNull();

    // Cédulas de persona natural se rechazan
    expect(canonicalizarNitJuridico(CEDULA_FICTICIA_10)).toBeNull();
    expect(canonicalizarNitJuridico(CEDULA_FICTICIA_8)).toBeNull();
  });
});

describe("resolverDivipola", () => {
  test("resuelve variantes de nombres SECOP y entidades con ciudad No Definido", () => {
    const bog = resolverDivipola("Distrito Capital de Bogotá", "Bogotá", "X");
    expect(bog.municipio.codigo).toBe("11001");
    expect(bog.resueltoPorEntidad).toBe(false);

    const cali = resolverDivipola("Valle del Cauca", "Cali", "X");
    expect(cali.municipio.codigo).toBe("76001");

    const victoria = resolverDivipola(
      "Valle del Cauca",
      "No Definido",
      "ALCALDIA MUNICIPAL DE LA VICTORIA VALLE",
    );
    expect(victoria.municipio.codigo).toBe("76403");
    expect(victoria.resueltoPorEntidad).toBe(true);

    const choco = resolverDivipola(
      "No Definido",
      "No Definido",
      "GOBERNACION DEL CHOCÓ.",
    );
    expect(choco.municipio.codigo).toBe("27001");
    expect(choco.resueltoPorEntidad).toBe(true);
  });
});

describe("fechas, cota superior EMPRESA_RECIENTE y semanas ISO", () => {
  test("convierte YYYYMMDD de RUES y aplica cotas inferior y superior en ventana de 12 meses", () => {
    expect(fechaRuesAIso("20260421")).toBe("2026-04-21");
    expect(fechaRuesAIso("invalida")).toBeNull();

    // Dentro de los 12 meses previos -> true
    expect(esMenosDe12MesesAntes("2026-01-15", "2026-09-01")).toBe(true);
    // Exactamente el mismo día de firma -> true
    expect(esMenosDe12MesesAntes("2026-09-01", "2026-09-01")).toBe(true);
    // Exactamente 12 meses antes -> false
    expect(esMenosDe12MesesAntes("2025-09-01", "2026-09-01")).toBe(false);
    // Matrícula POSTERIOR a la primera firma -> false (nunca se describe como previa al contrato)
    expect(esMenosDe12MesesAntes("2026-10-15", "2026-09-01")).toBe(false);
  });

  test("calcula semana ISO del día del sismo (2026-08-10 es lunes de W33)", () => {
    expect(semanaIso("2026-08-10")).toEqual({
      semana: "2026-W33",
      inicio: "2026-08-10",
      fin: "2026-08-16",
    });
  });
});

describe("seleccionarRegistroRuesVigente (desempate determinista con múltiples ACTIVA)", () => {
  test("dos filas ACTIVA para el mismo NIT producen el mismo ganador sin importar el orden de entrada", () => {
    const filaAntigua: RegistroRuesCrudo = {
      codigo_camara: "04",
      matricula: "000100",
      numero_identificacion: NIT_EMPRESA_A,
      fecha_matricula: "20200110",
      cod_ciiu_act_econ_pri: "4111",
      estado_matricula: "ACTIVA",
      ultimo_ano_renovado: "2025",
    };
    const filaReciente: RegistroRuesCrudo = {
      codigo_camara: "21",
      matricula: "000999",
      numero_identificacion: NIT_EMPRESA_A,
      fecha_matricula: "20240501",
      cod_ciiu_act_econ_pri: "7310",
      estado_matricula: "ACTIVA",
      ultimo_ano_renovado: "2026",
    };

    const g1 = seleccionarRegistroRuesVigente([filaAntigua, filaReciente]);
    const g2 = seleccionarRegistroRuesVigente([filaReciente, filaAntigua]);
    expect(g1).toEqual(filaReciente);
    expect(g2).toEqual(filaReciente);

    // Mismo año renovado y misma fecha -> desempate estable por codigo_camara + matricula
    const empateA: RegistroRuesCrudo = {
      ...filaReciente,
      codigo_camara: "02",
      matricula: "000200",
    };
    const empateB: RegistroRuesCrudo = {
      ...filaReciente,
      codigo_camara: "09",
      matricula: "000100",
    };
    expect(seleccionarRegistroRuesVigente([empateB, empateA])).toEqual(empateA);
    expect(seleccionarRegistroRuesVigente([empateA, empateB])).toEqual(empateA);
  });
});

describe("evaluarDecisionIdentidad (regla única por identidad)", () => {
  const idA = canonicalizarNitJuridico(NIT_EMPRESA_A);

  const casos: Array<{
    nombre: string;
    tiposDocContratos: string[];
    filasRues: RegistroRuesCrudo[];
    filasSecop: Array<{
      es_entidad?: string | null;
      tipo_empresa?: string | null;
    }>;
    esperado:
      | { publicar: true }
      | {
          publicar: false;
          motivoAnonimizacion:
            | "persona_natural"
            | "declaraciones_contradictorias"
            | "sin_declaracion_verificada";
        };
  }> = [
    {
      nombre:
        "RUES limpiamente societario y todos los contratos NIT -> publica",
      tiposDocContratos: ["NIT"],
      filasRues: [
        {
          organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS",
          categoria_matricula: "SOCIEDAD ó PERSONA JURIDICA PRINCIPAL ó ESAL",
        },
      ],
      filasSecop: [
        {
          es_entidad: "No",
          tipo_empresa: "Sociedad por acciones simplificada",
        },
      ],
      esperado: { publicar: true },
    },
    {
      nombre:
        "misma identidad con un contrato Cédula y otro NIT aunque RUES sea societario -> declaraciones_contradictorias",
      tiposDocContratos: ["Cédula de Ciudadanía", "NIT"],
      filasRues: [
        {
          organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS",
          categoria_matricula: "SOCIEDAD ó PERSONA JURIDICA PRINCIPAL ó ESAL",
        },
      ],
      filasSecop: [],
      esperado: {
        publicar: false,
        motivoAnonimizacion: "declaraciones_contradictorias",
      },
    },
    {
      nombre:
        "fila RUES con categoria PERSONA NATURAL junto a otra fila societaria -> declaraciones_contradictorias",
      tiposDocContratos: ["NIT"],
      filasRues: [
        {
          organizacion_juridica: "OTRAS SOCIEDADES",
          categoria_matricula: "PERSONA NATURAL",
        },
        {
          organizacion_juridica: "SOCIEDAD ANONIMA",
          categoria_matricula: "SOCIEDAD ó PERSONA JURIDICA PRINCIPAL ó ESAL",
        },
      ],
      filasSecop: [],
      esperado: {
        publicar: false,
        motivoAnonimizacion: "declaraciones_contradictorias",
      },
    },
    {
      nombre:
        "RUES societario limpio + SECOP Persona Natural colombiana -> declaraciones_contradictorias",
      tiposDocContratos: ["NIT"],
      filasRues: [
        {
          organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS",
          categoria_matricula: "SOCIEDAD ó PERSONA JURIDICA PRINCIPAL ó ESAL",
        },
      ],
      filasSecop: [
        { es_entidad: "No", tipo_empresa: "Persona Natural colombiana" },
      ],
      esperado: {
        publicar: false,
        motivoAnonimizacion: "declaraciones_contradictorias",
      },
    },
    {
      nombre:
        "SAS solo en SECOP sin fila RUES -> sin_declaracion_verificada (ruta SECOP retirada)",
      tiposDocContratos: ["NIT"],
      filasRues: [],
      filasSecop: [
        {
          es_entidad: "No",
          tipo_empresa: "Sociedad por acciones simplificada",
        },
      ],
      esperado: {
        publicar: false,
        motivoAnonimizacion: "sin_declaracion_verificada",
      },
    },
    {
      nombre:
        "es_entidad = Sí con tipo_empresa vacío -> sin_declaracion_verificada",
      tiposDocContratos: ["NIT"],
      filasRues: [],
      filasSecop: [{ es_entidad: "Sí", tipo_empresa: "" }],
      esperado: {
        publicar: false,
        motivoAnonimizacion: "sin_declaracion_verificada",
      },
    },
    {
      nombre:
        "CONSORCIO / PATRIMONIOS AUTONOMOS sin RUES -> sin_declaracion_verificada",
      tiposDocContratos: ["NIT"],
      filasRues: [],
      filasSecop: [{ es_entidad: "No", tipo_empresa: "Patrimonios Autónomos" }],
      esperado: {
        publicar: false,
        motivoAnonimizacion: "sin_declaracion_verificada",
      },
    },
    {
      nombre:
        "fila RUES con organizacion permitida pero categoria PERSONA NATURAL sola -> persona_natural",
      tiposDocContratos: ["NIT"],
      filasRues: [
        {
          organizacion_juridica: "OTRAS SOCIEDADES",
          categoria_matricula: "PERSONA NATURAL",
        },
      ],
      filasSecop: [],
      esperado: { publicar: false, motivoAnonimizacion: "persona_natural" },
    },
    {
      nombre:
        "RUES NO ASIGNADO + SECOP Persona Natural colombiana -> persona_natural",
      tiposDocContratos: ["NIT"],
      filasRues: [{ organizacion_juridica: "NO ASIGNADO" }],
      filasSecop: [
        { es_entidad: "No", tipo_empresa: "Persona Natural colombiana" },
      ],
      esperado: { publicar: false, motivoAnonimizacion: "persona_natural" },
    },
    {
      nombre: "sin fila en RUES ni fila en SECOP -> sin_declaracion_verificada",
      tiposDocContratos: ["NIT"],
      filasRues: [],
      filasSecop: [],
      esperado: {
        publicar: false,
        motivoAnonimizacion: "sin_declaracion_verificada",
      },
    },
  ];

  for (const caso of casos) {
    test(caso.nombre, () => {
      const d = evaluarDecisionIdentidad({
        tiposDocContratos: caso.tiposDocContratos,
        identidadNit: idA,
        nitCanonico: NIT_EMPRESA_A,
        ruesMarcaNaturalCrudo: false,
        filasRues: caso.filasRues,
        filasSecop: caso.filasSecop,
      });
      if (caso.esperado.publicar) {
        expect(d.publicar).toBe(true);
      } else {
        expect(d).toEqual(caso.esperado);
      }
    });
  }
});

describe("construirInstantanea (fixture puramente sintético sin red)", () => {
  const fixtureContratos: ContratoCrudo[] = [
    {
      id_contrato: "CO1.PCCNTR.FICT.002",
      urlproceso: { url: "https://community.secop.gov.co/ejemplo/2" },
      fecha_de_firma: "2026-08-18T00:00:00.000",
      nombre_entidad: "ENTIDAD MUNICIPAL PRUEBA A",
      nit_entidad: NIT_ENTIDAD_A,
      orden: "Territorial",
      departamento: "Risaralda",
      ciudad: "Pereira",
      tipodocproveedor: "Cédula de Ciudadanía",
      documento_proveedor: CEDULA_FICTICIA_10,
      proveedor_adjudicado: "PERSONA FICTICIA UNO",
      modalidad_de_contratacion: "Contratación directa",
      justificacion_modalidad_de: "Servicios profesionales",
      tipo_de_contrato: "Prestación de servicios",
      codigo_de_categoria_principal: "V1.80111604",
      objeto_del_contrato:
        "Arrendamiento en Calle 10 # 20-30 matrícula 290-12345 con PERSONA FICTICIA UNO",
      valor_del_contrato: "10000000",
      valor_facturado: "6000000",
      valor_pagado: "4000000",
      presupuesto_general_de_la_nacion_pgn: "0",
      sistema_general_de_participaciones: "0",
      sistema_general_de_regal_as: "0",
      recursos_propios_alcald_as_gobernaciones_y_resguardos_ind_genas_:
        "7000000",
      recursos_de_credito: "0",
      recursos_propios: "0",
    },
    {
      id_contrato: "CO1.PCCNTR.FICT.001",
      urlproceso: { url: "https://community.secop.gov.co/ejemplo/1" },
      fecha_de_firma: "2026-08-10T00:00:00.000",
      nombre_entidad: "GOBERNACION DE CALDAS",
      nit_entidad: NIT_ENTIDAD_B,
      orden: "Territorial",
      departamento: "Caldas",
      ciudad: "No Definido",
      tipodocproveedor: "NIT",
      documento_proveedor: NIT_EMPRESA_A_CON_DV,
      proveedor_adjudicado: "CONSTRUCTORA FICTICIA A SAS",
      codigo_proveedor: "7001",
      modalidad_de_contratacion: "Contratación directa",
      justificacion_modalidad_de: "Urgencia manifiesta",
      tipo_de_contrato: "Obra",
      codigo_de_categoria_principal: "V1.78101800",
      objeto_del_contrato: "Atención vial por sismo",
      valor_del_contrato: "50000000",
      valor_facturado: "50000000",
      valor_pagado: "20000000",
      presupuesto_general_de_la_nacion_pgn: "50000000",
      sistema_general_de_participaciones: "0",
      sistema_general_de_regal_as: "0",
      recursos_propios_alcald_as_gobernaciones_y_resguardos_ind_genas_: "0",
      recursos_de_credito: "0",
      recursos_propios: "0",
    },
    {
      id_contrato: "CO1.PCCNTR.FICT.003",
      urlproceso: { url: "https://community.secop.gov.co/ejemplo/3" },
      fecha_de_firma: "2026-08-19T00:00:00.000",
      nombre_entidad: "ENTIDAD MUNICIPAL PRUEBA A",
      nit_entidad: NIT_ENTIDAD_A,
      orden: "Territorial",
      departamento: "Risaralda",
      ciudad: "Pereira",
      tipodocproveedor: "NIT",
      documento_proveedor: NIT_EMPRESA_B,
      proveedor_adjudicado: "SUMINISTROS FICTICIOS B SAS",
      codigo_proveedor: "7002",
      modalidad_de_contratacion: "Contratación directa",
      justificacion_modalidad_de: "Urgencia manifiesta",
      tipo_de_contrato: "Suministros",
      codigo_de_categoria_principal: "V1.50101500",
      objeto_del_contrato: "Suministro de alimentos por terremoto",
      valor_del_contrato: "20000000",
      valor_facturado: "0",
      valor_pagado: "0",
      presupuesto_general_de_la_nacion_pgn: "0",
      sistema_general_de_participaciones: "20000000",
      sistema_general_de_regal_as: "0",
      recursos_propios_alcald_as_gobernaciones_y_resguardos_ind_genas_: "0",
      recursos_de_credito: "0",
      recursos_propios: "0",
    },
  ];

  test("anonimiza persona natural, conserva dinero en flujo y produce salida determinista incluso con RUES invertido", () => {
    const ruesMulti: RegistroRuesCrudo[] = [
      {
        codigo_camara: "04",
        matricula: "000100",
        numero_identificacion: NIT_EMPRESA_A,
        digito_verificacion: String(DV_EMPRESA_A),
        fecha_matricula: "20260325",
        fecha_actualizacion: "2026/11/20 12:00:00.000000000",
        cod_ciiu_act_econ_pri: "4111",
        estado_matricula: "CANCELADA",
        ultimo_ano_renovado: "2025",
        organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS",
      },
      {
        codigo_camara: "21",
        matricula: "000900",
        numero_identificacion: NIT_EMPRESA_A,
        digito_verificacion: String(DV_EMPRESA_A),
        fecha_matricula: "20260401",
        fecha_actualizacion: "2026/05/10 08:00:00.000000000",
        cod_ciiu_act_econ_pri: "7310",
        estado_matricula: "ACTIVA",
        ultimo_ano_renovado: "2026",
        organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS",
      },
      {
        codigo_camara: "21",
        matricula: "000950",
        numero_identificacion: NIT_EMPRESA_B,
        digito_verificacion: String(DV_EMPRESA_B),
        fecha_matricula: "20180101",
        fecha_actualizacion: "2026/04/01 08:00:00.000000000",
        cod_ciiu_act_econ_pri: "4711",
        estado_matricula: "ACTIVA",
        ultimo_ano_renovado: "2026",
        organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS",
      },
    ];

    const baseEntrada = {
      extraidoEn: "2026-12-12T19:00:00.000Z",
      corteDatos: "2026-12-12",
      fuentes: [
        {
          id: "jbjy-vk9h",
          nombre: "SECOP II",
          publicador: "CCE",
          url: "https://www.datos.gov.co/resource/jbjy-vk9h.json",
          filas: 3,
        },
      ],
      contratosCrudos: fixtureContratos,
      proveedoresSecop: [
        {
          codigo: "7001",
          nit: NIT_EMPRESA_A,
          fecha_creacion: "2026-08-11T00:00:00.000",
        },
        // Código 7002 pertenece a OTRA empresa (NIT_EMPRESA_C): debe rechazarse y NO asignar señal a NIT_EMPRESA_B
        {
          codigo: "7002",
          nit: NIT_EMPRESA_C,
          fecha_creacion: "2026-08-12T00:00:00.000",
        },
      ],
      registrosRues: ruesMulti,
      sanciones: [
        {
          documento_contratista: `${NIT_EMPRESA_B}-${DV_EMPRESA_B}`,
          numero_de_resolucion: "RES-FICT-1",
          valor_sancion: "1000000",
          fecha_de_firmeza: "2024-01-01",
        },
      ],
    };

    const res = construirInstantanea(baseEntrada);

    // Ordenado por id_contrato
    expect(res.contratos.map((c) => c.id)).toEqual([
      "CO1.PCCNTR.FICT.001",
      "CO1.PCCNTR.FICT.002",
      "CO1.PCCNTR.FICT.003",
    ]);

    // Privacidad estricta en persona natural (objeto siempre null y motivo explícito)
    const pn = res.contratos[1];
    expect(pn.proveedor).toEqual({
      tipo: "natural",
      id: "pn-0001",
      nombre: null,
      motivoAnonimizacion: "persona_natural",
    });
    expect(pn.objeto).toBeNull();
    const texto = JSON.stringify(res);
    expect(texto).not.toContain("PERSONA FICTICIA UNO");
    expect(texto).not.toContain(CEDULA_FICTICIA_10);
    expect(texto).not.toContain("Calle 10");

    // DIVIPOLA válido en todos los contratos
    for (const c of res.contratos) {
      expect(esMunicipioValido(c.entidad.divipola)).toBe(true);
    }

    // Empresa A: ganó la fila 2026 (actualizado 2026-05-10) -> año y fecha vienen de esa misma fila (no 2026-11-20 de la cancelada)
    // y ya no existe ACTIVIDAD_DISTINTA (solo EMPRESA_RECIENTE y REGISTRO_SECOP_POSTERIOR).
    const p1 = res.proveedores.find((p) => p.nit === NIT_EMPRESA_A_CON_DV);
    expect(p1?.ultimoAnoRenovado).toBe(2026);
    expect(p1?.ciiu).toBe("7310");
    expect(p1?.notaRegistro).toBe(
      "Última renovación visible en el registro abierto: 2026 (actualizado 2026-05-10).",
    );
    expect(p1?.senales.map((s) => s.codigo).sort()).toEqual([
      "EMPRESA_RECIENTE",
      "REGISTRO_SECOP_POSTERIOR",
    ]);

    // Empresa B: el respaldo por codigo 7002 traía NIT_EMPRESA_C (contradictorio) -> rechazado
    const p2 = res.proveedores.find((p) => p.nit === NIT_EMPRESA_B);
    expect(p2?.secopRegistradoEn).toBeNull();
    expect(p2?.senales.map((s) => s.codigo).sort()).toEqual(["SANCION_PREVIA"]);
    expect(p2?.senales[0]?.fuente).toBe("4n4q-k399");

    // Conservación exacta del dinero en las 6 capas del flujo (80 000 000 COP)
    expect(res.meta.totales.valorCop).toBe("80000000");
    for (const capa of res.flujo.capas) {
      const sumaCapa = res.flujo.nodos
        .filter((n) => n.capa === capa)
        .reduce((acc, n) => acc + BigInt(n.valorCop), 0n);
      expect(sumaCapa).toBe(80_000_000n);
    }

    // Determinismo de serialización con contratos y registros RUES invertidos
    const resInvertido = construirInstantanea({
      ...baseEntrada,
      contratosCrudos: [...fixtureContratos].reverse(),
      registrosRues: [...ruesMulti].reverse(),
    });
    expect(serializarDeterminista(res)).toBe(
      serializarDeterminista(resInvertido),
    );
  });

  test("anonimiza NIT de persona natural, NIT de 10 dígitos con DV inválido y RUES PERSONA NATURAL; no emite EMPRESA_RECIENTE si matrícula es posterior al contrato", () => {
    const res = construirInstantanea({
      extraidoEn: "2026-12-12T19:00:00.000Z",
      corteDatos: "2026-12-12",
      fuentes: [],
      contratosCrudos: [
        {
          ...fixtureContratos[1],
          id_contrato: "CO1.PCCNTR.FICT.010",
          codigo_proveedor: "PROV-010",
          tipodocproveedor: "NIT",
          documento_proveedor: CEDULA_FICTICIA_10,
          proveedor_adjudicado: "COMERCIANTE FICTICIO UNO",
        },
        {
          ...fixtureContratos[1],
          id_contrato: "CO1.PCCNTR.FICT.011",
          codigo_proveedor: "PROV-011",
          tipodocproveedor: "NIT",
          documento_proveedor: NIT_EMPRESA_A_DV_MALO,
          proveedor_adjudicado: "COMERCIANTE FICTICIO DV INVALIDO",
        },
        {
          ...fixtureContratos[1],
          id_contrato: "CO1.PCCNTR.FICT.012",
          codigo_proveedor: "PROV-012",
          tipodocproveedor: "NIT",
          documento_proveedor: NIT_EMPRESA_C,
          proveedor_adjudicado: "COMERCIANTE FICTICIO POR RUES",
        },
        {
          ...fixtureContratos[1],
          id_contrato: "CO1.PCCNTR.FICT.013",
          codigo_proveedor: "PROV-013",
          fecha_de_firma: "2026-08-15T00:00:00.000",
          tipodocproveedor: "NIT",
          documento_proveedor: NIT_EMPRESA_B,
          proveedor_adjudicado: "EMPRESA MATRICULA POSTERIOR SAS",
        },
      ],
      proveedoresSecop: [],
      registrosRues: [
        {
          numero_identificacion: NIT_EMPRESA_C,
          organizacion_juridica: "PERSONA NATURAL",
          estado_matricula: "ACTIVA",
        },
        {
          numero_identificacion: NIT_EMPRESA_B,
          digito_verificacion: String(DV_EMPRESA_B),
          fecha_matricula: "20261101", // posterior al contrato 2026-08-15
          estado_matricula: "ACTIVA",
          ultimo_ano_renovado: "2026",
          organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS",
        },
      ],
      sanciones: [],
    });

    // Los 3 primeros contratos quedan anonimizados: 1 persona natural (por RUES) y 2 sin_declaracion_verificada
    expect(res.meta.totales.contratosPersonaNatural).toBe(1);
    expect(res.meta.totales.contratosDeclaracionesContradictorias).toBe(0);
    expect(res.meta.totales.contratosSinDeclaracionVerificada).toBe(2);
    expect(res.meta.totales.proveedoresJuridicos).toBe(1);
    for (const c of res.contratos.slice(0, 3)) {
      expect(c.proveedor.tipo).toBe("natural");
      expect(c.proveedor.nombre).toBeNull();
      expect(c.proveedor.id).toMatch(/^pn-\d{4}$/);
      expect(c.objeto).toBeNull();
    }

    const texto = JSON.stringify({
      meta: res.meta,
      contratos: res.contratos,
      proveedores: res.proveedores,
      territorio: res.territorio,
      flujo: res.flujo,
      semanas: res.semanas,
    });
    expect(texto).not.toContain("COMERCIANTE FICTICIO");
    expect(texto).not.toContain(CEDULA_FICTICIA_10);
    expect(texto).not.toContain(NIT_EMPRESA_A_DV_MALO);
    expect(texto).not.toContain(NIT_EMPRESA_C);

    // Empresa B matriculada DESPUÉS de firmar su primer contrato NO dispara EMPRESA_RECIENTE
    const empB = res.proveedores.find((p) => p.nit === NIT_EMPRESA_B);
    expect(empB?.senales.some((s) => s.codigo === "EMPRESA_RECIENTE")).toBe(
      false,
    );
  });

  test("identidad única entre contratos: un proveedor con un contrato Cédula y otro NIT (mismo código/documento) se anonimiza en ambos; fecha centinela etiqueta 'corte'", () => {
    const nitConflictoCcNit = NIT_EMPRESA_A;
    const nitSasLimpia = NIT_EMPRESA_B;
    const nitConflictoSecopPn = NIT_EMPRESA_C;

    const res = construirInstantanea({
      extraidoEn: "2026-12-12T19:00:00.000Z",
      corteDatos: "2026-12-12",
      fuentes: [],
      contratosCrudos: [
        // 1a + 1b) Mismo código de proveedor y documento: un contrato CC y otro NIT -> anonimizado en AMBOS
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.401A",
          codigo_proveedor: "9001",
          tipodocproveedor: "Cédula de Ciudadanía",
          documento_proveedor: nitConflictoCcNit,
          proveedor_adjudicado: "DOBLE DECLARACION SINTETICA",
          objeto_del_contrato: "Objeto reservado contrato A",
        },
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.401B",
          codigo_proveedor: "9001",
          tipodocproveedor: "NIT",
          documento_proveedor: nitConflictoCcNit,
          proveedor_adjudicado: "DOBLE DECLARACION SINTETICA",
          objeto_del_contrato: "Objeto reservado contrato B",
        },
        // 2) RUES limpio con fecha centinela -> se publica con "(corte 2026-12-12)"
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.402",
          codigo_proveedor: "9002",
          tipodocproveedor: "NIT",
          documento_proveedor: nitSasLimpia,
          proveedor_adjudicado: "EMPRESA LIMPIA EN RUES SAS",
          codigo_de_categoria_principal: "V1.50101500",
          objeto_del_contrato: "Suministro público por sismo",
        },
        // 3) RUES societario pero SECOP declara Persona Natural colombiana -> declaraciones_contradictorias
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.403",
          codigo_proveedor: "9003",
          tipodocproveedor: "NIT",
          documento_proveedor: nitConflictoSecopPn,
          proveedor_adjudicado: "CONTRADICCION SECOP RUES SAS",
          objeto_del_contrato: "Objeto reservado por contradicción",
        },
      ],
      proveedoresSecop: [
        {
          codigo: "9001",
          nit: nitConflictoCcNit,
          tipo_empresa: "Sociedad por acciones simplificada",
        },
        {
          codigo: "9002",
          nit: nitSasLimpia,
          tipo_empresa: "Sociedad por acciones simplificada",
        },
        {
          codigo: "9003",
          nit: nitConflictoSecopPn,
          tipo_empresa: "Persona Natural colombiana",
        },
      ],
      registrosRues: [
        {
          codigo_camara: "21",
          matricula: "002001",
          numero_identificacion: nitConflictoCcNit,
          digito_verificacion: String(DV_EMPRESA_A),
          fecha_matricula: "20200101",
          cod_ciiu_act_econ_pri: "4711",
          estado_matricula: "ACTIVA",
          ultimo_ano_renovado: "2026",
          organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS",
          categoria_matricula: "SOCIEDAD ó PERSONA JURIDICA PRINCIPAL ó ESAL",
        },
        {
          codigo_camara: "21",
          matricula: "002002",
          numero_identificacion: nitSasLimpia,
          digito_verificacion: String(DV_EMPRESA_B),
          fecha_matricula: "20200101",
          fecha_actualizacion: "1900/01/01 00:00:00.000000000", // fecha centinela -> etiqueta "corte"
          cod_ciiu_act_econ_pri: "7310",
          estado_matricula: "CANCELADA",
          ultimo_ano_renovado: "2024",
          organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS",
          categoria_matricula: "SOCIEDAD ó PERSONA JURIDICA PRINCIPAL ó ESAL",
        },
        {
          codigo_camara: "21",
          matricula: "002003",
          numero_identificacion: nitConflictoSecopPn,
          digito_verificacion: String(
            digitoVerificacionNit(nitConflictoSecopPn),
          ),
          fecha_matricula: "20200101",
          cod_ciiu_act_econ_pri: "4711",
          estado_matricula: "ACTIVA",
          ultimo_ano_renovado: "2026",
          organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS",
          categoria_matricula: "SOCIEDAD ó PERSONA JURIDICA PRINCIPAL ó ESAL",
        },
      ],
      sanciones: [],
    });

    // 1a, 1b y 3 deben anonimizarse por completo con motivo declaraciones_contradictorias
    for (const idAnon of [
      "CO1.PCCNTR.FICT.401A",
      "CO1.PCCNTR.FICT.401B",
      "CO1.PCCNTR.FICT.403",
    ]) {
      const c = res.contratos.find((x) => x.id === idAnon);
      expect(c?.proveedor.tipo).toBe("natural");
      expect(c?.proveedor.motivoAnonimizacion).toBe(
        "declaraciones_contradictorias",
      );
      expect(c?.proveedor.id).toMatch(/^pn-\d{4}$/);
      expect(c?.proveedor.nombre).toBeNull();
      expect(c?.objeto).toBeNull();
    }

    expect(res.meta.totales.contratosDeclaracionesContradictorias).toBe(3);
    expect(res.meta.totales.proveedoresJuridicos).toBe(1);
    expect(res.proveedores.map((p) => p.nit)).toEqual([nitSasLimpia]);
    expect(res.proveedores[0]?.notaRegistro).toBe(
      "Última renovación visible en el registro abierto: 2024 (corte 2026-12-12).",
    );
    expect(esFechaCalendarioIso("2026-09-03")).toBe(true);
    expect(esFechaCalendarioIso("2026-02-30")).toBe(false);
    expect(fechaRuesAIso("20260230")).toBeNull();
  });

  test("sin ruta SECOP: proveedores sin RUES se anonimizan como sin_declaracion_verificada y NIT de entidad malformado no se cuenta", () => {
    const nitEsal = "800000040";
    const nitSasSinRues = "900000050";
    const nitEntidadPorFlag = "890000070";

    const res = construirInstantanea({
      extraidoEn: "2026-12-12T19:00:00.000Z",
      corteDatos: "2026-12-12",
      fuentes: [],
      contratosCrudos: [
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.101",
          nit_entidad: NIT_ENTIDAD_B,
          nombre_entidad: "ENTIDAD FICTICIA B",
          documento_proveedor: NIT_ENTIDAD_A,
          proveedor_adjudicado: "ORGANISMO COMPRADOR SIN REGISTRO",
        },
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.102",
          nit_entidad: NIT_ENTIDAD_A,
          nombre_entidad: "ENTIDAD FICTICIA A",
          documento_proveedor: nitEntidadPorFlag,
          proveedor_adjudicado: "ORGANISMO FICTICIO DOS",
        },
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.103",
          nit_entidad: NIT_ENTIDAD_A,
          nombre_entidad: "ENTIDAD FICTICIA A SECCIONAL",
          documento_proveedor: nitEsal,
          proveedor_adjudicado: "ORGANIZACION SOCIAL FICTICIA",
        },
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.104",
          nit_entidad: "NO-ES-NIT",
          nombre_entidad: "ENTIDAD SIN NIT VALIDO",
          documento_proveedor: nitSasSinRues,
          proveedor_adjudicado: "COMERCIAL FICTICIA SAS",
        },
      ],
      proveedoresSecop: [
        {
          codigo: "8002",
          nit: nitEntidadPorFlag,
          es_entidad: "Si",
          tipo_empresa: "Otro",
        },
        {
          codigo: "8003",
          nit: nitEsal,
          es_entidad: "No",
          tipo_empresa: "Entidades sin ánimo de lucro",
        },
        {
          codigo: "8004",
          nit: nitSasSinRues,
          es_entidad: "No",
          tipo_empresa: "Sociedad por acciones simplificada",
        },
      ],
      registrosRues: [],
      sanciones: [],
    });

    expect(res.proveedores).toEqual([]);
    expect(res.meta.totales.contratosSinDeclaracionVerificada).toBe(4);
    for (const c of res.contratos) {
      expect(c.proveedor.tipo).toBe("natural");
      expect(c.proveedor.motivoAnonimizacion).toBe(
        "sin_declaracion_verificada",
      );
      expect(c.proveedor.nombre).toBeNull();
      expect(c.objeto).toBeNull();
    }

    // 4 unidades contratantes, pero solo 2 NIT válidos (NO-ES-NIT no se cuenta)
    expect(res.meta.totales.entidades).toBe(4);
    expect(res.meta.totales.entidadesNit).toBe(2);
    expect(
      res.meta.advertencias.some((a) =>
        a.includes("4 unidades contratantes (2 NIT)"),
      ),
    ).toBe(true);
  });

  test("privacidad cruzada en el generador: anula el objeto de otro contrato que mencione a un proveedor anonimizado y exige cero fugas fuera de campos de entidad contratante", () => {
    const nitAnonComprador = NIT_ENTIDAD_A;
    const nitSas = NIT_EMPRESA_A;
    const nombreAnon = "CONSORCIO ANONIMO SINTETICO";
    const nombrePn = "MARIA PRIVADA SINTETICA";

    const entradaBase = {
      extraidoEn: "2026-12-12T19:00:00.000Z",
      corteDatos: "2026-12-12",
      fuentes: [],
      contratosCrudos: [
        // 1) Proveedor anonimizado (sin_declaracion_verificada) cuyo NIT también es entidad contratante de otro contrato
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.501",
          codigo_proveedor: "501",
          nit_entidad: NIT_ENTIDAD_B,
          nombre_entidad: "ENTIDAD CONTRATANTE PUBLICA B",
          documento_proveedor: nitAnonComprador,
          proveedor_adjudicado: nombreAnon,
          objeto_del_contrato: "Objeto propio del proveedor anonimizado",
        },
        // 2) Persona natural declarada (Cédula de Ciudadanía)
        {
          ...fixtureContratos[0],
          id_contrato: "CO1.PCCNTR.FICT.502",
          codigo_proveedor: "502",
          nit_entidad: nitAnonComprador,
          nombre_entidad: "ENTIDAD CONTRATANTE PUBLICA A",
          documento_proveedor: CEDULA_FICTICIA_10,
          proveedor_adjudicado: nombrePn,
        },
        // 3) Contrato jurídico verificado en RUES cuyo objeto menciona el nombre de MARIA PRIVADA SINTETICA -> objeto debe quedar null
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.503",
          codigo_proveedor: "503",
          nit_entidad: NIT_ENTIDAD_B,
          nombre_entidad: "ENTIDAD CONTRATANTE PUBLICA B",
          documento_proveedor: nitSas,
          proveedor_adjudicado: "EMPRESA VALIDA SINTETICA SAS",
          objeto_del_contrato: `Interventoría del contrato de ${nombrePn} en Pereira`,
        },
      ],
      proveedoresSecop: [
        {
          codigo: "501",
          nit: nitAnonComprador,
          es_entidad: "No",
          tipo_empresa: "Consorcio",
        },
        {
          codigo: "503",
          nit: nitSas,
          es_entidad: "No",
          tipo_empresa: "Sociedad por acciones simplificada",
        },
      ],
      registrosRues: [
        {
          codigo_camara: "21",
          matricula: "005003",
          numero_identificacion: nitSas,
          digito_verificacion: String(DV_EMPRESA_A),
          fecha_matricula: "20200101",
          cod_ciiu_act_econ_pri: "4711",
          estado_matricula: "ACTIVA",
          ultimo_ano_renovado: "2026",
          organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS",
          categoria_matricula: "SOCIEDAD ó PERSONA JURIDICA PRINCIPAL ó ESAL",
        },
      ],
      sanciones: [],
    };
    const res = construirInstantanea(entradaBase);

    // El objeto del contrato 503 fue anulado por mencionar a la persona natural anonimizada
    const c503 = res.contratos.find((c) => c.id === "CO1.PCCNTR.FICT.503");
    expect(c503?.objeto).toBeNull();
    expect(
      res.meta.advertencias.some((a) =>
        a.includes("1 contratos adicionales tuvieron su objeto omitido"),
      ),
    ).toBe(true);

    // Comprobación de mejor esfuerzo sobre bytes crudos: falla con código e índice únicamente (sin ruta ni nombre)
    let errorPlantado: Error | null = null;
    try {
      exigirPrivacidadSalida(
        {
          "necesidad.json": JSON.stringify({
            nota: `Referencia a ${nombrePn}`,
          }),
        },
        [{ nombresNormalizados: [nombrePn], documentos: [] }],
      );
    } catch (e) {
      errorPlantado = e as Error;
    }
    expect(errorPlantado).not.toBeNull();
    expect(errorPlantado?.message).toBe("ERR_PRIVACIDAD_SALIDA:#1:nombre:1");
    expect(errorPlantado?.message).not.toContain("necesidad.json");
    expect(errorPlantado?.message).not.toContain("nota");
    expect(errorPlantado?.message).not.toContain(nombrePn);
  });
});
