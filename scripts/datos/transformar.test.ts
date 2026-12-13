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
  fechaRuesAIso,
  normalizarObjeto,
  notaSinDatoRegistro,
  pesosDesdeDecimal,
  type RegistroRuesCrudo,
  resolverDivipola,
  seleccionarRegistroRuesVigente,
  semanaIso,
  serializarDeterminista,
  tieneEvidenciaPositivaPersonaJuridica,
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

describe("tieneEvidenciaPositivaPersonaJuridica", () => {
  const idA = canonicalizarNitJuridico(NIT_EMPRESA_A);

  const casos: Array<{
    nombre: string;
    filasRues: RegistroRuesCrudo[];
    filasSecop: Array<{
      es_entidad?: string | null;
      tipo_empresa?: string | null;
    }>;
    esperado: boolean;
  }> = [
    {
      nombre: "es_entidad = Sí con tipo_empresa vacío -> no",
      filasRues: [],
      filasSecop: [{ es_entidad: "Sí", tipo_empresa: "" }],
      esperado: false,
    },
    {
      nombre: "es_entidad = Sí con tipo_empresa = OTRO -> no",
      filasRues: [],
      filasSecop: [{ es_entidad: "Sí", tipo_empresa: "Otro" }],
      esperado: false,
    },
    {
      nombre: "CONSORCIO en SECOP -> no",
      filasRues: [],
      filasSecop: [{ es_entidad: "No", tipo_empresa: "Consorcio" }],
      esperado: false,
    },
    {
      nombre: "UNION TEMPORAL en SECOP -> no",
      filasRues: [],
      filasSecop: [{ es_entidad: "No", tipo_empresa: "Unión Temporal" }],
      esperado: false,
    },
    {
      nombre: "PATRIMONIOS AUTONOMOS en SECOP -> no",
      filasRues: [],
      filasSecop: [{ es_entidad: "No", tipo_empresa: "Patrimonios Autónomos" }],
      esperado: false,
    },
    {
      nombre:
        "fila RUES con organizacion_juridica permitida y categoria_matricula PERSONA NATURAL sola -> no",
      filasRues: [
        {
          organizacion_juridica: "OTRAS SOCIEDADES",
          categoria_matricula: "PERSONA NATURAL",
        },
      ],
      filasSecop: [],
      esperado: false,
    },
    {
      nombre:
        "fila RUES con categoria PERSONA NATURAL más otra fila limpiamente societaria -> sí",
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
      esperado: true,
    },
    {
      nombre: "SAS en SECOP únicamente -> sí",
      filasRues: [],
      filasSecop: [
        {
          es_entidad: "No",
          tipo_empresa: "Sociedad por acciones simplificada",
        },
      ],
      esperado: true,
    },
    {
      nombre: "persona natural en RUES sin nada societario -> no",
      filasRues: [{ organizacion_juridica: "PERSONA NATURAL" }],
      filasSecop: [],
      esperado: false,
    },
    {
      nombre:
        "persona natural en SECOP con número con forma societaria y RUES NO ASIGNADO -> no",
      filasRues: [{ organizacion_juridica: "NO ASIGNADO" }],
      filasSecop: [
        { es_entidad: "No", tipo_empresa: "Persona Natural colombiana" },
      ],
      esperado: false,
    },
    {
      nombre: "sin fila en RUES ni fila en SECOP -> no",
      filasRues: [],
      filasSecop: [],
      esperado: false,
    },
  ];

  for (const caso of casos) {
    test(caso.nombre, () => {
      expect(
        tieneEvidenciaPositivaPersonaJuridica({
          tipoDoc: "NIT",
          identidadNit: idA,
          filasRues: caso.filasRues,
          filasSecop: caso.filasSecop,
        }),
      ).toBe(caso.esperado);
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
          tipodocproveedor: "NIT",
          documento_proveedor: CEDULA_FICTICIA_10,
          proveedor_adjudicado: "COMERCIANTE FICTICIO UNO",
        },
        {
          ...fixtureContratos[1],
          id_contrato: "CO1.PCCNTR.FICT.011",
          tipodocproveedor: "NIT",
          documento_proveedor: NIT_EMPRESA_A_DV_MALO,
          proveedor_adjudicado: "COMERCIANTE FICTICIO DV INVALIDO",
        },
        {
          ...fixtureContratos[1],
          id_contrato: "CO1.PCCNTR.FICT.012",
          tipodocproveedor: "NIT",
          documento_proveedor: NIT_EMPRESA_C,
          proveedor_adjudicado: "COMERCIANTE FICTICIO POR RUES",
        },
        {
          ...fixtureContratos[1],
          id_contrato: "CO1.PCCNTR.FICT.013",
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

    // Los 3 primeros contratos quedan anonimizados: 1 persona natural (por RUES) y 2 forma_no_verificada
    expect(res.meta.totales.contratosPersonaNatural).toBe(1);
    expect(res.meta.totales.contratosFormaNoVerificada).toBe(2);
    expect(res.meta.totales.proveedoresJuridicos).toBe(1);
    for (const c of res.contratos.slice(0, 3)) {
      expect(c.proveedor.tipo).toBe("natural");
      expect(c.proveedor.nombre).toBeNull();
      expect(c.proveedor.id).toMatch(/^pn-\d{4}$/);
      expect(c.objeto).toBeNull();
    }

    const texto = JSON.stringify(res);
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

  test("identidad positiva, fechas de la misma fila y etiqueta 'corte': NO ASIGNADO y sin evidencia se anonimizan; fecha centinela etiqueta 'corte'", () => {
    const nitNoAsignado = NIT_EMPRESA_A;
    const nitSasConCentinela = NIT_EMPRESA_B;
    const nitSinEvidencia = NIT_EMPRESA_C;

    const res = construirInstantanea({
      extraidoEn: "2026-12-12T19:00:00.000Z",
      corteDatos: "2026-12-12",
      fuentes: [],
      contratosCrudos: [
        // 1) RUES con "NO ASIGNADO" + SECOP Persona Natural -> debe anonimizarse
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.401",
          tipodocproveedor: "NIT",
          documento_proveedor: nitNoAsignado,
          proveedor_adjudicado: "COMERCIANTE NATURAL SINTETICO UNO",
          objeto_del_contrato:
            "Objeto privado de comerciante natural por sismo",
        },
        // 2) RUES con forma societaria en lista blanca + fecha_actualizacion centinela -> se publica con "(corte 2026-12-12)" y cero señales de actividad/matrícula
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.402",
          tipodocproveedor: "NIT",
          documento_proveedor: nitSasConCentinela,
          proveedor_adjudicado: "EMPRESA CORROBORADA EN RUES SAS",
          codigo_de_categoria_principal: "V1.50101500",
          objeto_del_contrato: "Suministro público por sismo",
        },
        // 3) NIT de 9 dígitos sin fila RUES ni SECOP -> debe anonimizarse (sin inferencia por forma del número)
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.403",
          tipodocproveedor: "NIT",
          documento_proveedor: nitSinEvidencia,
          proveedor_adjudicado: "SIN EVIDENCIA SINTETICA",
          objeto_del_contrato: "Objeto reservado sin evidencia",
        },
      ],
      proveedoresSecop: [
        {
          codigo: "9001",
          nit: nitNoAsignado,
          tipo_empresa: "Persona Natural colombiana",
        },
        {
          codigo: "9002",
          nit: nitSasConCentinela,
          tipo_empresa: "Persona Natural colombiana",
        },
      ],
      registrosRues: [
        {
          codigo_camara: "21",
          matricula: "002001",
          numero_identificacion: nitNoAsignado,
          digito_verificacion: String(DV_EMPRESA_A),
          fecha_matricula: "20200101",
          cod_ciiu_act_econ_pri: "4711",
          estado_matricula: "ACTIVA",
          ultimo_ano_renovado: "2026",
          organizacion_juridica: "NO ASIGNADO",
        },
        {
          codigo_camara: "21",
          matricula: "002002",
          numero_identificacion: nitSasConCentinela,
          digito_verificacion: String(DV_EMPRESA_B),
          fecha_matricula: "20200101",
          fecha_actualizacion: "1900/01/01 00:00:00.000000000", // fecha centinela -> etiqueta "corte"
          cod_ciiu_act_econ_pri: "7310",
          estado_matricula: "CANCELADA",
          ultimo_ano_renovado: "2024",
          organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS",
        },
      ],
      sanciones: [],
    });

    // 1 y 3 deben anonimizarse por completo antes de emitir cualquier archivo
    for (const idAnon of ["CO1.PCCNTR.FICT.401", "CO1.PCCNTR.FICT.403"]) {
      const c = res.contratos.find((x) => x.id === idAnon);
      expect(c?.proveedor.tipo).toBe("natural");
      expect(c?.proveedor.id).toMatch(/^pn-\d{4}$/);
      expect(c?.proveedor.nombre).toBeNull();
      expect(c?.objeto).toBeNull();
    }

    const json = JSON.stringify(res);
    expect(json).not.toContain("COMERCIANTE NATURAL SINTETICO UNO");
    expect(json).not.toContain("SIN EVIDENCIA SINTETICA");
    expect(json).not.toContain(nitNoAsignado);
    expect(json).not.toContain(nitSinEvidencia);
    expect(json).not.toContain("Objeto privado de comerciante natural");
    expect(json).not.toContain("Objeto reservado sin evidencia");

    // 2 tiene forma societaria en lista blanca RUES -> se conserva, sin ACTIVIDAD_DISTINTA ni MATRICULA_NO_ACTIVA ni SIN_RENOVAR
    expect(res.proveedores.map((p) => p.nit)).toEqual([nitSasConCentinela]);
    expect(res.proveedores[0]?.senales).toEqual([]);
    // Fecha centinela 1900/01/01 cae al corte del conjunto etiquetado como "corte" (no "actualizado" ni "registro del")
    expect(res.proveedores[0]?.notaRegistro).toBe(
      "Última renovación visible en el registro abierto: 2024 (corte 2026-12-12).",
    );
    expect(esFechaCalendarioIso("2026-09-03")).toBe(true);
    expect(esFechaCalendarioIso("2026-02-30")).toBe(false);
    expect(fechaRuesAIso("20260230")).toBeNull();
  });

  test("SIN_REGISTRO_ABIERTO, nota de ausencia fechada con fuente y conteo de entidadesNit sin NIT malformados", () => {
    const nitEsal = "800000040";
    const nitSasConEsEntidadYComprador = "900000050";
    const nitContradictorioSecop = "900000060";
    const nitEntidadPorFlag = "890000070";

    const res = construirInstantanea({
      extraidoEn: "2026-12-12T19:00:00.000Z",
      corteDatos: "2026-12-12",
      fuentes: [],
      contratosCrudos: [
        // 1) Solo rol de comprador sin forma jurídica verificada en RUES ni SECOP -> se anonimiza
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.101",
          nit_entidad: NIT_ENTIDAD_B,
          nombre_entidad: "ENTIDAD FICTICIA B",
          documento_proveedor: NIT_ENTIDAD_A,
          proveedor_adjudicado: "ORGANISMO COMPRADOR SIN REGISTRO",
        },
        // 2) Proveedor marcado es_entidad = "Si" sin tipo mercantil -> publicado y excluido de matrícula mercantil ("no")
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.102",
          nit_entidad: NIT_ENTIDAD_A,
          nombre_entidad: "ENTIDAD FICTICIA A",
          documento_proveedor: nitEntidadPorFlag,
          proveedor_adjudicado: "ORGANISMO FICTICIO DOS",
        },
        // 3) Entidad sin ánimo de lucro según tipo_empresa -> publicado y excluido ("no")
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.103",
          nit_entidad: NIT_ENTIDAD_A,
          nombre_entidad: "ENTIDAD FICTICIA A SECCIONAL",
          documento_proveedor: nitEsal,
          proveedor_adjudicado: "ORGANIZACION SOCIAL FICTICIA",
        },
        // 4) SAS comercial sin RUES aunque figure como compradora y con es_entidad = "Si" -> forma jurídica prevalece, SÍ dispara SIN_REGISTRO_ABIERTO
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.104",
          nit_entidad: nitSasConEsEntidadYComprador,
          nombre_entidad: "COMERCIAL FICTICIA SAS",
          documento_proveedor: nitSasConEsEntidadYComprador,
          proveedor_adjudicado: "COMERCIAL FICTICIA SAS",
        },
        // 5) Entidad con filas SECOP contradictorias (mercantil y no mercantil) sin RUES -> obligacion indeterminada -> nota de ausencia con fuente y corte; nit_entidad malformado NO se cuenta
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.105",
          nit_entidad: "NO-ES-NIT",
          nombre_entidad: "ENTIDAD SIN NIT VALIDO",
          documento_proveedor: nitContradictorioSecop,
          proveedor_adjudicado: "ENTIDAD MIXTA SINTETICA",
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
          nit: nitSasConEsEntidadYComprador,
          es_entidad: "Si",
          tipo_empresa: "Sociedad por acciones simplificada",
        },
        {
          codigo: "8005",
          nit: nitContradictorioSecop,
          es_entidad: "No",
          tipo_empresa: "Sociedad por acciones simplificada",
        },
        {
          codigo: "8006",
          nit: nitContradictorioSecop,
          es_entidad: "No",
          tipo_empresa: "Entidades sin ánimo de lucro",
        },
      ],
      registrosRues: [],
      sanciones: [],
    });

    // Solo rol de comprador sin forma jurídica verificada -> anonimizado
    const cCompradorSolo = res.contratos.find(
      (c) => c.id === "CO1.PCCNTR.FICT.101",
    );
    expect(cCompradorSolo?.proveedor.tipo).toBe("natural");
    expect(cCompradorSolo?.proveedor.nombre).toBeNull();
    expect(cCompradorSolo?.objeto).toBeNull();
    expect(res.proveedores.some((p) => p.nit === NIT_ENTIDAD_A)).toBe(false);

    // es_entidad = Sí con tipo_empresa = "Otro" NO autoriza publicación -> anonimizado como forma_no_verificada
    const cEntFlag = res.contratos.find((c) => c.id === "CO1.PCCNTR.FICT.102");
    expect(cEntFlag?.proveedor.tipo).toBe("natural");
    expect(cEntFlag?.proveedor.motivoAnonimizacion).toBe("forma_no_verificada");
    expect(cEntFlag?.proveedor.nombre).toBeNull();
    expect(cEntFlag?.objeto).toBeNull();
    expect(res.proveedores.some((p) => p.nit === nitEntidadPorFlag)).toBe(
      false,
    );

    // ESAL -> publicado, excluido ("no")
    const pEsal = res.proveedores.find((p) => p.nit === nitEsal);
    expect(pEsal?.senales).toEqual([]);
    expect(pEsal?.notaRegistro).toBeNull();

    // SAS comercial con es_entidad = Sí y rol comprador -> forma mercantil prevalece, dispara señal fechada con ID de fuente y tipoFechaFuente = "corte"
    const pMerc = res.proveedores.find(
      (p) => p.nit === nitSasConEsEntidadYComprador,
    );
    expect(pMerc?.senales.map((s) => s.codigo)).toEqual([
      "SIN_REGISTRO_ABIERTO",
    ]);
    expect(pMerc?.senales[0]?.fuente).toBe("c82u-588k");
    expect(pMerc?.senales[0]?.fechaFuente).toBe("2026-12-12");
    expect(pMerc?.senales[0]?.tipoFechaFuente).toBe("corte");
    expect(pMerc?.notaRegistro).toBeNull();

    // Indeterminado con nota de ausencia que nombra la fuente consultada y su fecha de corte
    const pInd = res.proveedores.find((p) => p.nit === nitContradictorioSecop);
    expect(pInd?.senales).toEqual([]);
    expect(pInd?.notaRegistro).toBe(notaSinDatoRegistro("2026-12-12"));
    expect(pInd?.notaRegistro).toContain("RUES abierto");
    expect(pInd?.notaRegistro).toContain("Confecámaras");
    expect(pInd?.notaRegistro).toContain("corte 2026-12-12");

    // 5 unidades contratantes, pero solo 3 NIT válidos (NO-ES-NIT no se cuenta)
    expect(res.meta.totales.entidades).toBe(5);
    expect(res.meta.totales.entidadesNit).toBe(3);
    expect(
      res.meta.advertencias.some((a) =>
        a.includes("5 unidades contratantes (3 NIT)"),
      ),
    ).toBe(true);
  });

  test("privacidad cruzada: anula el objeto de otro contrato que mencione a un proveedor anonimizado y no filtra nombre ni documento fuera de campos de entidad contratante", () => {
    const nitAnonComprador = NIT_ENTIDAD_A;
    const nitSas = NIT_EMPRESA_A;
    const nombreAnon = "CONSORCIO ANONIMO SINTETICO";
    const nombrePn = "MARIA PRIVADA SINTETICA";

    const res = construirInstantanea({
      extraidoEn: "2026-12-12T19:00:00.000Z",
      corteDatos: "2026-12-12",
      fuentes: [],
      contratosCrudos: [
        // 1) Proveedor anonimizado (forma_no_verificada) cuyo NIT también es entidad contratante de otro contrato
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.501",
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
          nit_entidad: nitAnonComprador,
          nombre_entidad: "ENTIDAD CONTRATANTE PUBLICA A",
          documento_proveedor: CEDULA_FICTICIA_10,
          proveedor_adjudicado: nombrePn,
        },
        // 3) Contrato jurídico cuyo objeto menciona el nombre de MARIA PRIVADA SINTETICA -> su objeto debe quedar null
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.503",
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
      registrosRues: [],
      sanciones: [],
    });

    // El objeto del contrato 503 fue anulado por mencionar a la persona natural anonimizada
    const c503 = res.contratos.find((c) => c.id === "CO1.PCCNTR.FICT.503");
    expect(c503?.objeto).toBeNull();
    expect(
      res.meta.advertencias.some((a) =>
        a.includes("1 contratos adicionales tuvieron su objeto omitido"),
      ),
    ).toBe(true);

    // Recorrer TODOS los archivos generados excluyendo únicamente campos explícitos de entidad contratante
    const sensibles = [
      nombreAnon,
      nombrePn,
      nitAnonComprador,
      CEDULA_FICTICIA_10,
    ];
    const fugas: string[] = [];
    function esCampoEntidadContratante(
      archivo: string,
      ruta: string,
      valor: string,
      padre: Record<string, unknown> | undefined,
    ): boolean {
      if (
        archivo === "contratos" &&
        /^\[\d+\]\.entidad\.(nit|nombre)$/.test(ruta)
      ) {
        return true;
      }
      if (
        archivo === "flujo" &&
        /^nodos\[\d+\]\.(id|etiqueta)$/.test(ruta) &&
        padre?.capa === "entidad"
      ) {
        return true;
      }
      if (
        archivo === "flujo" &&
        /^enlaces\[\d+\]\.(origen|destino)$/.test(ruta) &&
        valor.startsWith("entidad:")
      ) {
        return true;
      }
      return false;
    }

    function recorrer(
      archivo: string,
      valor: unknown,
      ruta: string,
      padre?: Record<string, unknown>,
    ) {
      if (typeof valor === "string") {
        if (esCampoEntidadContratante(archivo, ruta, valor, padre)) return;
        for (const s of sensibles) {
          if (valor.toUpperCase().includes(s.toUpperCase())) {
            fugas.push(`${archivo}:${ruta}`);
          }
        }
      } else if (Array.isArray(valor)) {
        for (let i = 0; i < valor.length; i++) {
          recorrer(archivo, valor[i], `${ruta}[${i}]`);
        }
      } else if (valor && typeof valor === "object") {
        const obj = valor as Record<string, unknown>;
        for (const [k, v] of Object.entries(obj)) {
          recorrer(archivo, v, ruta ? `${ruta}.${k}` : k, obj);
        }
      }
    }

    for (const [archivo, contenido] of Object.entries({
      contratos: res.contratos,
      proveedores: res.proveedores,
      flujo: res.flujo,
      territorio: res.territorio,
      semanas: res.semanas,
      meta: res.meta,
    })) {
      recorrer(archivo, contenido, "");
    }

    expect(fugas).toEqual([]);
  });
});
