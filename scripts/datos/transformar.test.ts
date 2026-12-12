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
  evaluarActividadDistinta,
  extraerCiiusRues,
  fechaRuesAIso,
  NOTA_SIN_DATO_REGISTRO,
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

describe("evaluarActividadDistinta", () => {
  test("marca cuando CIIU y UNSPSC conocidos no coinciden y omite cuando son afines", () => {
    const ajena = evaluarActividadDistinta("7310", ["78"]);
    expect(ajena?.distinta).toBe(true);
    expect(ajena?.seccionCiiu).toBe("M");

    const afin = evaluarActividadDistinta("4111", ["72"]);
    expect(afin?.distinta).toBe(false);

    expect(evaluarActividadDistinta(null, ["72"])).toBeNull();
    expect(evaluarActividadDistinta("4111", ["99"])).toBeNull();
  });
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
        cod_ciiu_act_econ_pri: "4111",
        estado_matricula: "ACTIVA",
        ultimo_ano_renovado: "2025",
      },
      {
        codigo_camara: "21",
        matricula: "000900",
        numero_identificacion: NIT_EMPRESA_A,
        digito_verificacion: String(DV_EMPRESA_A),
        fecha_matricula: "20260401",
        cod_ciiu_act_econ_pri: "7310",
        estado_matricula: "ACTIVA",
        ultimo_ano_renovado: "2026",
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

    // Privacidad estricta en persona natural (objeto siempre null)
    const pn = res.contratos[1];
    expect(pn.proveedor).toEqual({
      tipo: "natural",
      id: "pn-0001",
      nombre: null,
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

    // Empresa A: ganó la fila ACTIVA más reciente (2026, CIIU 7310) -> ACTIVIDAD_DISTINTA + EMPRESA_RECIENTE + REGISTRO_SECOP_POSTERIOR
    const p1 = res.proveedores.find((p) => p.nit === NIT_EMPRESA_A_CON_DV);
    expect(p1?.ultimoAnoRenovado).toBe(2026);
    expect(p1?.ciiu).toBe("7310");
    expect(p1?.senales.map((s) => s.codigo).sort()).toEqual([
      "ACTIVIDAD_DISTINTA",
      "EMPRESA_RECIENTE",
      "REGISTRO_SECOP_POSTERIOR",
    ]);

    // Empresa B: el respaldo por codigo 7002 traía NIT_EMPRESA_C (contradictorio) -> rechazado,
    // sin registro SECOP válido ni RUES -> nota neutra en vez de SIN_REGISTRO_ABIERTO
    const p2 = res.proveedores.find((p) => p.nit === NIT_EMPRESA_B);
    expect(p2?.secopRegistradoEn).toBeNull();
    expect(p2?.notaRegistro).toBe(NOTA_SIN_DATO_REGISTRO);
    expect(p2?.senales.map((s) => s.codigo).sort()).toEqual(["SANCION_PREVIA"]);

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
        },
      ],
      sanciones: [],
    });

    // Los 3 primeros contratos deben quedar anonimizados como persona natural con objeto = null
    expect(res.meta.totales.contratosPersonaNatural).toBe(3);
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

  test("ACTIVIDAD_DISTINTA considera todas las columnas CIIU en todas las filas RUES y nombra las actividades evaluadas", () => {
    const nitConAdicionales = NIT_EMPRESA_A;
    const nitSinCompatibles = NIT_EMPRESA_B;

    const res = construirInstantanea({
      extraidoEn: "2026-12-12T19:00:00.000Z",
      corteDatos: "2026-12-12",
      fuentes: [],
      contratosCrudos: [
        // Forma exacta de regresión: CIIU principal 9499 (sección S), segmento contratado 50 (alimentos),
        // actividades adicionales 5621 y 5619 (sección I, compatibles con segmento 50) -> NO debe disparar.
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.301",
          documento_proveedor: nitConAdicionales,
          proveedor_adjudicado: "OPERADOR ALIMENTARIO FICTICIO SAS",
          codigo_de_categoria_principal: "V1.50101500",
        },
        // Ninguna actividad (primaria ni secundaria/ciiu3/ciiu4) compatible con segmento 50 -> SÍ dispara.
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.302",
          documento_proveedor: nitSinCompatibles,
          proveedor_adjudicado: "PUBLICIDAD Y ARQUITECTURA FICTICIA SAS",
          codigo_de_categoria_principal: "V1.50101500",
        },
      ],
      proveedoresSecop: [],
      registrosRues: [
        {
          codigo_camara: "21",
          matricula: "001001",
          numero_identificacion: nitConAdicionales,
          digito_verificacion: String(DV_EMPRESA_A),
          fecha_matricula: "20180101",
          fecha_actualizacion: "2026/10/15 14:20:00.000000000",
          cod_ciiu_act_econ_pri: "9499",
          cod_ciiu_act_econ_sec: "5621",
          ciiu3: "5619",
          estado_matricula: "ACTIVA",
          ultimo_ano_renovado: "2026",
          organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS",
        },
        {
          codigo_camara: "21",
          matricula: "001002",
          numero_identificacion: nitSinCompatibles,
          digito_verificacion: String(DV_EMPRESA_B),
          fecha_matricula: "20180101",
          fecha_actualizacion: "2026/09/03 09:00:00.000000000",
          cod_ciiu_act_econ_pri: "7310",
          cod_ciiu_act_econ_sec: "7111",
          ciiu3: "7020",
          estado_matricula: "CANCELADA",
          ultimo_ano_renovado: "2024",
          organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS",
        },
      ],
      sanciones: [],
    });

    expect(
      extraerCiiusRues([
        {
          cod_ciiu_act_econ_pri: "9499",
          cod_ciiu_act_econ_sec: "5621",
          ciiu3: "5619",
          ciiu4: "4711",
        },
      ]),
    ).toEqual(["4711", "5619", "5621", "9499"]);

    const pCompatible = res.proveedores.find(
      (p) => p.nit === nitConAdicionales,
    );
    expect(pCompatible?.senales).toEqual([]);
    expect(pCompatible?.notaRegistro).toBe(
      "Última renovación visible en el registro abierto: 2026 (actualizado 2026-10-15).",
    );

    const pAjena = res.proveedores.find((p) => p.nit === nitSinCompatibles);
    // MATRICULA_NO_ACTIVA y SIN_RENOVAR ya no se emiten; solo ACTIVIDAD_DISTINTA con fecha de fila y CIIU evaluados
    expect(pAjena?.senales.map((s) => s.codigo)).toEqual([
      "ACTIVIDAD_DISTINTA",
    ]);
    expect(pAjena?.senales[0]?.detalle).toContain("7020, 7111, 7310");
    expect(pAjena?.senales[0]?.fuente).toBe("c82u-588k");
    expect(pAjena?.senales[0]?.fechaFuente).toBe("2026-09-03");
    expect(esFechaCalendarioIso("2026-09-03")).toBe(true);
    expect(esFechaCalendarioIso("2026-02-30")).toBe(false);
    expect(fechaRuesAIso("20260230")).toBeNull();
    expect(pAjena?.notaRegistro).toBe(
      "Última renovación visible en el registro abierto: 2024 (actualizado 2026-09-03).",
    );
  });

  test("identidad: Persona Natural colombiana en SECOP sin respaldo societario en RUES se anonimiza; con RUES societario se conserva", () => {
    const nitPnSinRues = NIT_EMPRESA_A;
    const nitSasConErrorSecop = NIT_EMPRESA_B;

    const res = construirInstantanea({
      extraidoEn: "2026-12-12T19:00:00.000Z",
      corteDatos: "2026-12-12",
      fuentes: [],
      contratosCrudos: [
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.401",
          tipodocproveedor: "NIT",
          documento_proveedor: nitPnSinRues,
          proveedor_adjudicado: "COMERCIANTE NATURAL SINTETICO UNO",
          objeto_del_contrato:
            "Objeto privado de comerciante natural por sismo",
        },
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.402",
          tipodocproveedor: "NIT",
          documento_proveedor: nitSasConErrorSecop,
          proveedor_adjudicado: "EMPRESA CORROBORADA EN RUES SAS",
          objeto_del_contrato: "Suministro público por sismo",
        },
      ],
      proveedoresSecop: [
        {
          codigo: "9001",
          nit: nitPnSinRues,
          tipo_empresa: "Persona Natural colombiana",
        },
        {
          codigo: "9002",
          nit: nitSasConErrorSecop,
          tipo_empresa: "Persona Natural colombiana",
        },
      ],
      registrosRues: [
        {
          codigo_camara: "21",
          matricula: "002002",
          numero_identificacion: nitSasConErrorSecop,
          digito_verificacion: String(DV_EMPRESA_B),
          fecha_matricula: "20200101",
          fecha_actualizacion: "1900/01/01 00:00:00.000000000", // fecha centinela -> usa extracción
          cod_ciiu_act_econ_pri: "4711",
          estado_matricula: "ACTIVA",
          ultimo_ano_renovado: "2026",
          organizacion_juridica: "SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS",
        },
      ],
      sanciones: [],
    });

    // El primero debe anonimizarse por completo antes de emitir cualquier archivo
    const cPn = res.contratos.find((c) => c.id === "CO1.PCCNTR.FICT.401");
    expect(cPn?.proveedor.tipo).toBe("natural");
    expect(cPn?.proveedor.id).toMatch(/^pn-\d{4}$/);
    expect(cPn?.proveedor.nombre).toBeNull();
    expect(cPn?.objeto).toBeNull();

    const json = JSON.stringify(res);
    expect(json).not.toContain("COMERCIANTE NATURAL SINTETICO UNO");
    expect(json).not.toContain(nitPnSinRues);
    expect(json).not.toContain("Objeto privado de comerciante natural");

    // El segundo tiene respaldo societario en RUES -> se conserva como persona jurídica
    expect(res.proveedores.map((p) => p.nit)).toEqual([nitSasConErrorSecop]);
    // Fecha centinela 1900/01/01 cae al corte de extracción (2026-12-12)
    expect(res.proveedores[0]?.notaRegistro).toBe(
      "Última renovación visible en el registro abierto: 2026 (actualizado 2026-12-12).",
    );
  });

  test("SIN_REGISTRO_ABIERTO: forma jurídica verificada prevalece sobre rol de comprador y es_entidad; rol comprador solo es indeterminado; NIT de entidad vacío no se cuenta", () => {
    const nitEsal = "800000040";
    const nitSasConEsEntidadYComprador = "900000050";
    const nitIndeterminado = "900000060";
    const nitEntidadPorFlag = "890000070";

    const res = construirInstantanea({
      extraidoEn: "2026-12-12T19:00:00.000Z",
      corteDatos: "2026-12-12",
      fuentes: [],
      contratosCrudos: [
        // 1) Proveedor cuyo NIT también figura como comprador en el corte, sin forma jurídica verificada -> indeterminado (nota neutra, sin señal ni exclusión)
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.101",
          nit_entidad: NIT_ENTIDAD_B,
          nombre_entidad: "ENTIDAD FICTICIA B",
          documento_proveedor: NIT_ENTIDAD_A,
          proveedor_adjudicado: "ORGANISMO FICTICIO UNO",
        },
        // 2) Proveedor marcado es_entidad = "Si" sin tipo mercantil -> excluido ("no")
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.102",
          nit_entidad: NIT_ENTIDAD_A,
          nombre_entidad: "ENTIDAD FICTICIA A",
          documento_proveedor: nitEntidadPorFlag,
          proveedor_adjudicado: "ORGANISMO FICTICIO DOS",
        },
        // 3) Entidad sin ánimo de lucro según tipo_empresa -> excluido ("no")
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
        // 5) Tipo "Otro" sin RUES + nit_entidad malformado/vacío que NO debe contarse en entidadesNit
        {
          ...fixtureContratos[2],
          id_contrato: "CO1.PCCNTR.FICT.105",
          nit_entidad: "NO-ES-NIT",
          nombre_entidad: "ENTIDAD SIN NIT VALIDO",
          documento_proveedor: nitIndeterminado,
          proveedor_adjudicado: "ENTIDAD FICTICIA SIN TIPO",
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
          nit: nitIndeterminado,
          es_entidad: "No",
          tipo_empresa: "Otro",
        },
      ],
      registrosRues: [],
      sanciones: [],
    });

    // Rol de comprador por sí solo -> indeterminado (nota neutra, sin señal)
    const pCompradorSolo = res.proveedores.find((p) => p.nit === NIT_ENTIDAD_A);
    expect(pCompradorSolo?.senales).toEqual([]);
    expect(pCompradorSolo?.notaRegistro).toBe(NOTA_SIN_DATO_REGISTRO);

    // es_entidad = Sí sin tipo mercantil -> excluido ("no")
    const pEntFlag = res.proveedores.find((p) => p.nit === nitEntidadPorFlag);
    expect(pEntFlag?.senales).toEqual([]);
    expect(pEntFlag?.notaRegistro).toBeNull();

    // ESAL -> excluido ("no")
    const pEsal = res.proveedores.find((p) => p.nit === nitEsal);
    expect(pEsal?.senales).toEqual([]);
    expect(pEsal?.notaRegistro).toBeNull();

    // SAS comercial con es_entidad = Sí y rol comprador -> forma mercantil prevalece, dispara señal fechada
    const pMerc = res.proveedores.find(
      (p) => p.nit === nitSasConEsEntidadYComprador,
    );
    expect(pMerc?.senales.map((s) => s.codigo)).toEqual([
      "SIN_REGISTRO_ABIERTO",
    ]);
    expect(pMerc?.senales[0]?.fuente).toBe("c82u-588k");
    expect(pMerc?.senales[0]?.fechaFuente).toBe("2026-12-12");
    expect(pMerc?.notaRegistro).toBeNull();

    const pInd = res.proveedores.find((p) => p.nit === nitIndeterminado);
    expect(pInd?.senales).toEqual([]);
    expect(pInd?.notaRegistro).toBe(NOTA_SIN_DATO_REGISTRO);

    // 5 unidades contratantes, pero solo 3 NIT válidos (NO-ES-NIT no se cuenta)
    expect(res.meta.totales.entidades).toBe(5);
    expect(res.meta.totales.entidadesNit).toBe(3);
    expect(
      res.meta.advertencias.some((a) =>
        a.includes("5 unidades contratantes (3 NIT)"),
      ),
    ).toBe(true);
  });
});
