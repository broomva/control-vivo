import { describe, expect, test } from "bun:test";
import { esMunicipioValido } from "@control-vivo/ontology";
import {
  type ContratoCrudo,
  construirInstantanea,
  esMenosDe12MesesAntes,
  esNitPersonaJuridica,
  evaluarActividadDistinta,
  fechaRuesAIso,
  normalizarObjeto,
  pesosDesdeDecimal,
  resolverDivipola,
  semanaIso,
  serializarDeterminista,
} from "./transformar";

describe("pesosDesdeDecimal", () => {
  test("redondea a peso entero sin flotantes (mitad hacia arriba)", () => {
    expect(pesosDesdeDecimal("1000.49")).toBe(1000n);
    expect(pesosDesdeDecimal("1000.50")).toBe(1001n);
    expect(pesosDesdeDecimal("237978857557.00")).toBe(237_978_857_557n);
    expect(pesosDesdeDecimal("0.5")).toBe(1n);
    expect(pesosDesdeDecimal("0.49999")).toBe(0n);
    expect(pesosDesdeDecimal("-50")).toBe(0n);
    expect(pesosDesdeDecimal(null)).toBe(0n);
  });
});

describe("normalizarObjeto (privacidad Ley 1581)", () => {
  test("trunca a 280 caracteres y conserva texto sin secuencias de 6+ dígitos", () => {
    const largo = "A".repeat(350);
    const out = normalizarObjeto(largo, false);
    expect(out).not.toBeNull();
    expect(out?.length).toBeLessThanOrEqual(280);
  });

  test("anula el objeto en persona natural si contiene 6 o más dígitos seguidos", () => {
    expect(
      normalizarObjeto("Apoyo técnico contrato según cédula 1088123456", true),
    ).toBeNull();
    expect(
      normalizarObjeto("Apoyo técnico en el municipio en 2026 (5 meses)", true),
    ).toBe("Apoyo técnico en el municipio en 2026 (5 meses)");
    // En persona jurídica se conserva aunque mencione un número de proceso largo
    expect(
      normalizarObjeto("Obra civil código 20260810 en Pereira", false),
    ).toBe("Obra civil código 20260810 en Pereira");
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

describe("fechas y semanas ISO", () => {
  test("convierte YYYYMMDD de RUES y evalúa ventana de 12 meses", () => {
    expect(fechaRuesAIso("20260421")).toBe("2026-04-21");
    expect(fechaRuesAIso("invalida")).toBeNull();
    expect(esMenosDe12MesesAntes("2026-01-15", "2026-09-01")).toBe(true);
    expect(esMenosDe12MesesAntes("2025-09-01", "2026-09-01")).toBe(false);
  });

  test("calcula semana ISO del día del sismo (2026-08-10 es lunes de W33)", () => {
    expect(semanaIso("2026-08-10")).toEqual({
      semana: "2026-W33",
      inicio: "2026-08-10",
      fin: "2026-08-16",
    });
  });
});

describe("evaluarActividadDistinta", () => {
  test("marca cuando CIIU y UNSPSC conocidos no coinciden y omite cuando son afines", () => {
    const ajena = evaluarActividadDistinta("7310", ["78"]);
    expect(ajena?.distinta).toBe(true);
    expect(ajena?.seccionCiiu).toBe("M");

    const afin = evaluarActividadDistinta("4111", ["72"]);
    expect(afin?.distinta).toBe(false);

    // Sin CIIU o con segmento fuera de tabla no emite falsa alarma
    expect(evaluarActividadDistinta(null, ["72"])).toBeNull();
    expect(evaluarActividadDistinta("4111", ["99"])).toBeNull();
  });
});

describe("construirInstantanea (fixture puro sin red)", () => {
  const fixtureContratos: ContratoCrudo[] = [
    {
      id_contrato: "CO1.PCCNTR.002",
      urlproceso: { url: "https://community.secop.gov.co/ejemplo/2" },
      fecha_de_firma: "2026-08-18T00:00:00.000",
      nombre_entidad: "ALCALDIA DE PEREIRA",
      nit_entidad: "891480030",
      orden: "Territorial",
      departamento: "Risaralda",
      ciudad: "Pereira",
      tipodocproveedor: "Cédula de Ciudadanía",
      documento_proveedor: "1088999888",
      proveedor_adjudicado: "NOMBRE QUE NO DEBE APARECER",
      modalidad_de_contratacion: "Contratación directa",
      justificacion_modalidad_de: "Servicios profesionales",
      tipo_de_contrato: "Prestación de servicios",
      codigo_de_categoria_principal: "V1.80111604",
      objeto_del_contrato: "Apoyo logístico con referencia 1088999888 en sismo",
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
      id_contrato: "CO1.PCCNTR.001",
      urlproceso: { url: "https://community.secop.gov.co/ejemplo/1" },
      fecha_de_firma: "2026-08-10T00:00:00.000",
      nombre_entidad: "GOBERNACION DE CALDAS",
      nit_entidad: "890801052",
      orden: "Territorial",
      departamento: "Caldas",
      ciudad: "No Definido",
      tipodocproveedor: "NIT",
      documento_proveedor: "902050515",
      proveedor_adjudicado: "CONSTRUCTORA PRUEBA SAS",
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
      id_contrato: "CO1.PCCNTR.003",
      urlproceso: { url: "https://community.secop.gov.co/ejemplo/3" },
      fecha_de_firma: "2026-08-19T00:00:00.000",
      nombre_entidad: "ALCALDIA DE PEREIRA",
      nit_entidad: "891480030",
      orden: "Territorial",
      departamento: "Risaralda",
      ciudad: "Pereira",
      tipodocproveedor: "NIT",
      documento_proveedor: "800123456",
      proveedor_adjudicado: "ENTIDAD SIN RUES SAS",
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

  test("anonimiza persona natural, calcula señales, conserva dinero en flujo y produce salida determinista", () => {
    const res = construirInstantanea({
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
          nit: "902050515",
          fecha_creacion: "2026-08-11T00:00:00.000",
        },
      ],
      registrosRues: [
        {
          numero_identificacion: "902050515",
          fecha_matricula: "20260325",
          cod_ciiu_act_econ_pri: "7310",
          estado_matricula: "CANCELADA",
          ultimo_ano_renovado: "2025",
        },
      ],
      sanciones: [
        {
          documento_contratista: "800123456",
          numero_de_resolucion: "RES-1",
          valor_sancion: "1000000",
          fecha_de_firmeza: "2024-01-01",
        },
      ],
    });

    // Ordenado por id_contrato
    expect(res.contratos.map((c) => c.id)).toEqual([
      "CO1.PCCNTR.001",
      "CO1.PCCNTR.002",
      "CO1.PCCNTR.003",
    ]);

    // Privacidad en persona natural
    const pn = res.contratos[1];
    expect(pn.proveedor).toEqual({
      tipo: "natural",
      id: "pn-0001",
      nombre: null,
    });
    expect(pn.objeto).toBeNull();
    expect(JSON.stringify(res)).not.toContain("NOMBRE QUE NO DEBE APARECER");
    expect(JSON.stringify(res)).not.toContain("1088999888");

    // DIVIPOLA válido en todos los contratos y territorios
    for (const c of res.contratos) {
      expect(esMunicipioValido(c.entidad.divipola)).toBe(true);
    }

    // Proveedores jurídicos (solo NIT) y todas las señales esperadas
    expect(res.proveedores.length).toBe(2);
    const p1 = res.proveedores.find((p) => p.nit === "902050515");
    expect(p1?.senales.map((s) => s.codigo).sort()).toEqual([
      "ACTIVIDAD_DISTINTA",
      "EMPRESA_RECIENTE",
      "MATRICULA_NO_ACTIVA",
      "REGISTRO_SECOP_POSTERIOR",
      "SIN_RENOVAR",
    ]);
    const p2 = res.proveedores.find((p) => p.nit === "800123456");
    expect(p2?.senales.map((s) => s.codigo).sort()).toEqual([
      "SANCION_PREVIA",
      "SIN_REGISTRO_ABIERTO",
    ]);

    // Conservación exacta del dinero en las 6 capas del flujo (80 000 000 COP)
    expect(res.meta.totales.valorCop).toBe("80000000");
    for (const capa of res.flujo.capas) {
      const sumaCapa = res.flujo.nodos
        .filter((n) => n.capa === capa)
        .reduce((acc, n) => acc + BigInt(n.valorCop), 0n);
      expect(sumaCapa).toBe(80_000_000n);
    }
    // Incluye sin_desagregar por los 3 000 000 no cubiertos en CO1.PCCNTR.002
    const sinDes = res.flujo.nodos.find(
      (n) => n.id === "fuente:sin_desagregar",
    );
    expect(sinDes?.valorCop).toBe("3000000");

    // Determinismo de serialización (orden inverso de entrada da bytes idénticos)
    const resInvertido = construirInstantanea({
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
      contratosCrudos: [...fixtureContratos].reverse(),
      proveedoresSecop: [
        {
          codigo: "7001",
          nit: "902050515",
          fecha_creacion: "2026-08-11T00:00:00.000",
        },
      ],
      registrosRues: [
        {
          numero_identificacion: "902050515",
          fecha_matricula: "20260325",
          cod_ciiu_act_econ_pri: "7310",
          estado_matricula: "CANCELADA",
          ultimo_ano_renovado: "2025",
        },
      ],
      sanciones: [
        {
          documento_contratista: "800123456",
          numero_de_resolucion: "RES-1",
          valor_sancion: "1000000",
          fecha_de_firmeza: "2024-01-01",
        },
      ],
    });
    expect(serializarDeterminista(res)).toBe(
      serializarDeterminista(resInvertido),
    );
  });

  test("anonimiza contratos con tipodocproveedor=NIT cuando el NIT es cédula o RUES dice PERSONA NATURAL", () => {
    expect(esNitPersonaJuridica("902050515")).toBe(true);
    expect(esNitPersonaJuridica("8002051667")).toBe(true);
    expect(esNitPersonaJuridica("1116160348")).toBe(false);
    expect(esNitPersonaJuridica("98765432")).toBe(false);

    const res = construirInstantanea({
      extraidoEn: "2026-12-12T19:00:00.000Z",
      corteDatos: "2026-12-12",
      fuentes: [],
      contratosCrudos: [
        {
          ...fixtureContratos[1],
          id_contrato: "CO1.PCCNTR.010",
          tipodocproveedor: "NIT",
          documento_proveedor: "1116160348",
          proveedor_adjudicado: "COMERCIANTE NATURAL UNO",
        },
        {
          ...fixtureContratos[1],
          id_contrato: "CO1.PCCNTR.011",
          tipodocproveedor: "NIT",
          documento_proveedor: "900111222",
          proveedor_adjudicado: "COMERCIANTE NATURAL POR RUES",
        },
      ],
      proveedoresSecop: [],
      registrosRues: [
        {
          numero_identificacion: "900111222",
          organizacion_juridica: "PERSONA NATURAL",
          estado_matricula: "ACTIVA",
        },
      ],
      sanciones: [],
    });

    expect(res.proveedores).toEqual([]);
    expect(res.meta.totales.proveedoresJuridicos).toBe(0);
    expect(res.meta.totales.contratosPersonaNatural).toBe(2);
    for (const c of res.contratos) {
      expect(c.proveedor.tipo).toBe("natural");
      expect(c.proveedor.nombre).toBeNull();
      expect(c.proveedor.id).toMatch(/^pn-\d{4}$/);
    }
    const texto = JSON.stringify(res);
    expect(texto).not.toContain("COMERCIANTE NATURAL");
    expect(texto).not.toContain("1116160348");
    expect(texto).not.toContain("900111222");
  });
});
