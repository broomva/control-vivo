import { expect, test } from "bun:test";
import {
  actividadAfinARubro,
  actividadDeOtraSeccion,
  alertaActividadProveedor,
  bloqueoPorEstadoProveedor,
  claveFacturaSinCufe,
  clavePagoSecop,
  cufeValido,
  digitoVerificacionNit,
  esFacturaSinCufe,
  evaluarFacturaSecop,
  evaluarPagoSecop,
  facturaParecida,
  MAXIMO_ORDINARIO_COP,
  MAXIMO_TARDIO_COP,
  nitValido,
  normalizarNumeroFactura,
  verificarFacturaDianSimulada,
  verificarProveedorSimulado,
} from "./verificaciones";

test("solo el estado precalificado habilita contratar, validar facturas y pagar", () => {
  expect(bloqueoPorEstadoProveedor("precalificado")).toBeNull();
  expect(bloqueoPorEstadoProveedor("nuevo_en_revision")).toEqual({
    nivel: "bloqueo",
    codigo: "PROVEEDOR_SIN_PRECALIFICAR",
    mensaje:
      "Resuelva primero la revisión del proveedor. Solo se puede contratar o pagar a un proveedor precalificado.",
  });
  for (const estado of ["rechazado", null, undefined, "desconocido"]) {
    expect(bloqueoPorEstadoProveedor(estado)).toEqual({
      nivel: "bloqueo",
      codigo: "PROVEEDOR_SIN_PRECALIFICAR",
      mensaje:
        "El proveedor no está habilitado. Solo se puede contratar o pagar a un proveedor precalificado.",
    });
  }
});

test("NIT por módulo 11, incluidos residuos cero y uno", () => {
  expect(digitoVerificacionNit("900123456")).toBe(8);
  expect(digitoVerificacionNit("900123455")).toBe(0);
  expect(digitoVerificacionNit("900123459")).toBe(1);
  expect(nitValido("900123456-8")).toBe(true);
  for (const nit of [
    "900123456-7",
    "900123456",
    "9001234568",
    "900.123.456-8",
    "0-0",
    "",
  ]) {
    expect(nitValido(nit)).toBe(false);
  }
});

const proveedor = {
  nit: "900123456-8",
  fechaConstitucion: "2025-02-01",
  fechaCreacionWorkspace: "2026-01-25",
  beneficiariosFinales: ["Sol del Río"],
  contratosPrevios: 1,
};

test("al cumplir doce meses califica y el máximo baja solo después del séptimo día", () => {
  expect(verificarProveedorSimulado(proveedor, "2026-02-01")).toEqual({
    simulada: true,
    enListaRestrictiva: false,
    estado: "precalificado",
    hallazgos: [],
    montoMaximoCop: MAXIMO_ORDINARIO_COP,
  });
  expect(
    verificarProveedorSimulado(proveedor, "2026-02-02").montoMaximoCop,
  ).toBe(MAXIMO_TARDIO_COP);
  expect(MAXIMO_TARDIO_COP).toBeLessThan(MAXIMO_ORDINARIO_COP);
  expect(
    verificarProveedorSimulado(
      { ...proveedor, nit: "900123456-7" },
      "2026-02-01",
    ),
  ).toMatchObject({
    estado: "rechazado",
    hallazgos: ["NIT_INVALIDO"],
  });
});

test("los hallazgos de la verificación simulada se acumulan incluso en año bisiesto", () => {
  expect(
    verificarProveedorSimulado(
      {
        ...proveedor,
        fechaConstitucion: "2023-03-01",
        fechaCreacionWorkspace: "2024-01-01",
        beneficiariosFinales: [],
        contratosPrevios: 0,
      },
      "2024-02-29",
    ),
  ).toEqual({
    simulada: true,
    enListaRestrictiva: false,
    estado: "nuevo_en_revision",
    montoMaximoCop: MAXIMO_TARDIO_COP,
    hallazgos: [
      "EMPRESA_RECIENTE",
      "SIN_BENEFICIARIOS_FINALES",
      "SIN_EXPERIENCIA",
    ],
  });
});

test("la DIAN simulada solo acepta 96 caracteres hexadecimales", () => {
  const cufe = "aB09".repeat(24);
  expect(cufeValido(cufe)).toBe(true);
  expect(verificarFacturaDianSimulada(cufe)).toMatchObject({
    simulada: true,
    valida: true,
  });
  for (const invalido of [cufe.slice(1), `${cufe}0`, `g${cufe.slice(1)}`]) {
    expect(verificarFacturaDianSimulada(invalido)).toMatchObject({
      simulada: true,
      valida: false,
    });
  }
});

test("la actividad normaliza espacios y mayúsculas del rubro antes de comparar el CIIU", () => {
  expect(actividadAfinARubro(" 4111 ", " Alojamiento ")).toBe(true);
  expect(alertaActividadProveedor(" 3110 ", " alojamiento ")).toMatchObject({
    codigo: "PROVEEDOR_ACTIVIDAD_AJENA",
    datos: { actividadCiiu: "3110", rubroCodigo: "ALOJAMIENTO" },
  });
});

test("la construcción es afín a demolición y obras viales, incluido el caso real 4290", () => {
  for (const codigo of ["ESCOMBROS", "VIAS"]) {
    for (const ciiu of ["4111", "4290", "4311"]) {
      expect(actividadAfinARubro(ciiu, codigo)).toBe(true);
      expect(alertaActividadProveedor(ciiu, codigo)).toBeNull();
    }
  }
});

test("para un rubro estimado se descartan actividades cercanas o sin afinidad conocida", () => {
  expect(actividadDeOtraSeccion("3600", "ESCOMBROS")).toBe(false);
  expect(actividadDeOtraSeccion("4390", "SERVICIOS")).toBe(false);
  expect(actividadDeOtraSeccion("5511", "ALIMENTACION")).toBe(false);
  expect(actividadDeOtraSeccion("9499", "ALIMENTACION")).toBe(false);
  expect(actividadDeOtraSeccion("4390", "ALIMENTACION")).toBe(true);
});

test("los guiones Unicode no cambian la identidad de la factura", () => {
  for (const guion of "\u2010\u2011\u2012\u2013\u2014\u2015\u2212") {
    expect(normalizarNumeroFactura(`FE${guion}0123`)).toBe("FE123");
  }
});

test("la actividad ajena solo se determina para rubros con afinidades definidas", () => {
  expect(actividadAfinARubro("3600", "AGUA")).toBe(true);
  expect(actividadAfinARubro("5611", "ALIMENTACION")).toBe(true);
  expect(actividadAfinARubro("5611", "VIAS")).toBe(false);
  expect(actividadAfinARubro("5611", "OTRO")).toBe("no determinable");
  expect(actividadAfinARubro("5611", "RESERVA")).toBe("no determinable");
});

test("facturas parecidas exigen mismo NIT y monto, número distinto y hasta siete días en ambos sentidos", () => {
  const a = {
    nitEmisor: proveedor.nit,
    montoCop: "19000000000000000",
    numero: "A",
    fecha: "2026-01-30",
  };
  const b = { ...a, numero: "B", fecha: "2026-02-06" };
  expect(facturaParecida(a, b)).toBe(true);
  expect(facturaParecida(b, a)).toBe(true);
  for (const cambio of [
    { nitEmisor: "900123455-0" },
    { montoCop: "19000000000000001" },
    { numero: "A" },
    { fecha: "2026-02-07" },
  ]) {
    expect(facturaParecida(a, { ...b, ...cambio })).toBe(false);
  }
});

test("la similitud descarta variantes del mismo número de factura", () => {
  const factura = {
    nitEmisor: proveedor.nit,
    montoCop: "15000",
    numero: "FV-1",
    fecha: "2026-03-01",
  };
  for (const numero of ["fv-1", "FV  1", " Fv \t- 1 "]) {
    expect(facturaParecida(factura, { ...factura, numero })).toBe(false);
  }
});

test("la clave de factura unifica guiones, espacios y ceros iniciales de cada parte numérica", () => {
  for (const numero of ["FE-0123", "fe 123", "FE0123", "FE123"]) {
    expect(normalizarNumeroFactura(numero)).toBe("FE123");
  }
  expect(normalizarNumeroFactura("000")).toBe("0");
  expect(normalizarNumeroFactura("a-002B-00030")).toBe("A2B30");
  expect(normalizarNumeroFactura("fe-0124")).toBe("FE124");
});

test("la lista restrictiva simulada rechaza un NIT ficticio con dígito válido", () => {
  const nit = "999999999999999-2";
  expect(nitValido(nit)).toBe(true);
  expect(
    verificarProveedorSimulado({ ...proveedor, nit }, "2026-02-01"),
  ).toMatchObject({
    simulada: true,
    enListaRestrictiva: true,
    estado: "rechazado",
    hallazgos: ["PROVEEDOR_LISTA_RESTRICTIVA"],
  });
});

test("claveFacturaSinCufe es determinística, marcada como sin_cufe y nunca simula un CUFE", () => {
  const c1 = claveFacturaSinCufe({
    contratoId: "CO1.PCCNTR.9901294",
    fecha: "2026-11-27 21:03:00",
    montoCop: "181165347",
    secuencia: 1,
  });
  const c2 = claveFacturaSinCufe({
    contratoId: "CO1.PCCNTR.9901294",
    fecha: "2026-11-27",
    montoCop: "181165347",
    secuencia: 1,
  });
  const c3 = claveFacturaSinCufe({
    contratoId: "CO1.PCCNTR.9901294",
    fecha: null,
    montoCop: "0",
    secuencia: 2,
  });
  expect(c1).toBe("sin_cufe:CO1.PCCNTR.9901294:2026-11-27:181165347:1");
  expect(c1).toBe(c2);
  expect(c3).toBe("sin_cufe:CO1.PCCNTR.9901294:sin-fecha:0:2");
  expect(esFacturaSinCufe(c1)).toBe(true);
  expect(cufeValido(c1)).toBe(false);
  expect(
    clavePagoSecop({
      contratoId: "CO1.PCCNTR.9901294",
      fecha: null,
      montoCop: "45299561",
      secuencia: 1,
    }),
  ).toBe("pago_secop:CO1.PCCNTR.9901294:sin-fecha:45299561:1");
});

test("evaluarFacturaSecop alerta hecho por hecho con fuente SECOP, sin doble conteo de clase y sin bloqueo", () => {
  const base = {
    claveSecop: "sin_cufe:CO1.PCCNTR.1:2026-09-15:600000:1",
    contratoId: "CO1.PCCNTR.1",
    montoCop: 600_000n,
    facturadoClasesPrevioCop: 500_000n,
    valorContratoCop: 1_000_000n,
    claseNumero: 2,
    claseYaRegistrada: false,
    fechaFactura: "2026-09-15",
    fechaInicioContrato: "2026-09-01",
    fechaFinContrato: "2026-10-01",
    duplicadoMismaFechaMonto: false,
  };
  const supera = evaluarFacturaSecop(base);
  expect(supera).toHaveLength(1);
  expect(supera[0]).toMatchObject({
    nivel: "revision",
    codigo: "DIFERENCIA_ENTRE_FUENTES",
    datos: { sinCufe: true, origen: "secop_sin_cufe", claseNumero: 2 },
  });
  expect(supera[0].mensaje).toContain("SECOP II sin CUFE");
  expect(supera[0].mensaje).toContain("2026-09-15");

  // Misma clase repetida (p. ej. Registro + Pagado de una sola factura) no duplica
  expect(evaluarFacturaSecop({ ...base, claseYaRegistrada: true })).toEqual([]);

  // 60 -> 120 en la misma clase (contrato 100) eleva el máximo de la clase y sí alerta DIFERENCIA_ENTRE_FUENTES
  const subeClase = evaluarFacturaSecop({
    claveSecop: "sin_cufe:CO1.PCCNTR.1B:2026-09-20:120:1",
    contratoId: "CO1.PCCNTR.1B",
    montoCop: 120n,
    facturadoClasesPrevioCop: 60n,
    facturadoOtrasClasesCop: 0n,
    claseMaxPrevioCop: 60n,
    valorContratoCop: 100n,
    claseNumero: 10,
    claseYaRegistrada: true,
    fechaFactura: "2026-09-20",
    fechaInicioContrato: "2026-09-01",
    duplicadoMismaFechaMonto: false,
  });
  expect(subeClase).toHaveLength(1);
  expect(subeClase[0]).toMatchObject({
    nivel: "revision",
    codigo: "DIFERENCIA_ENTRE_FUENTES",
    datos: { facturadoCop: "120", diferenciaCop: "20" },
  });

  // Sin totales opcionales, cae al monto entrante y tampoco omite el control (120 > 100)
  expect(
    evaluarFacturaSecop({
      claveSecop: "sin_cufe:CO1.PCCNTR.1B:2026-09-20:120:1",
      contratoId: "CO1.PCCNTR.1B",
      montoCop: 120n,
      facturadoClasesPrevioCop: 60n,
      valorContratoCop: 100n,
      claseNumero: 10,
      claseYaRegistrada: true,
      fechaFactura: "2026-09-20",
      fechaInicioContrato: "2026-09-01",
      duplicadoMismaFechaMonto: false,
    }),
  ).toHaveLength(1);

  // 60 -> 50 en la misma clase (contrato 100) conserva máximo 60 <= 100 y no alerta
  expect(
    evaluarFacturaSecop({
      claveSecop: "sin_cufe:CO1.PCCNTR.1B:2026-09-20:50:1",
      contratoId: "CO1.PCCNTR.1B",
      montoCop: 50n,
      facturadoClasesPrevioCop: 60n,
      facturadoOtrasClasesCop: 0n,
      claseMaxPrevioCop: 60n,
      valorContratoCop: 100n,
      claseNumero: 10,
      claseYaRegistrada: true,
      fechaFactura: "2026-09-20",
      fechaInicioContrato: "2026-09-01",
      duplicadoMismaFechaMonto: false,
    }),
  ).toEqual([]);

  const antes = evaluarFacturaSecop({
    ...base,
    facturadoClasesPrevioCop: 0n,
    fechaFactura: "2026-08-25",
  });
  expect(antes).toHaveLength(1);
  expect(antes[0]).toMatchObject({
    nivel: "revision",
    codigo: "FACTURA_FUERA_DE_VIGENCIA",
    datos: { motivoVigencia: "anterior_a_inicio" },
  });
  expect(antes[0].mensaje).toContain("2026-08-25");
  expect(antes[0].mensaje).toContain("2026-09-01");

  const despues = evaluarFacturaSecop({
    ...base,
    facturadoClasesPrevioCop: 0n,
    fechaFactura: "2026-10-15",
  });
  expect(despues).toHaveLength(1);
  expect(despues[0]).toMatchObject({
    nivel: "revision",
    codigo: "FACTURA_FUERA_DE_VIGENCIA",
    datos: { motivoVigencia: "posterior_a_fin" },
  });

  const duplicado = evaluarFacturaSecop({
    ...base,
    facturadoClasesPrevioCop: 0n,
    duplicadoMismaFechaMonto: true,
  });
  expect(duplicado).toHaveLength(1);
  expect(duplicado[0]).toMatchObject({
    nivel: "revision",
    codigo: "FACTURA_PARECIDA",
  });
  expect(duplicado[0].mensaje).toContain(
    "Posible duplicado en SECOP II sin CUFE",
  );
  expect(duplicado[0].mensaje).not.toContain("emisor");
});

test("evaluarPagoSecop evalúa por fecha solo pagos Pagado con fechaReal e ignora planeados y rechazados", () => {
  const sinFacturaPorFecha = evaluarPagoSecop({
    clavePago: "pago_secop:CO1.PCCNTR.2:2026-09-11:200000:1",
    contratoId: "CO1.PCCNTR.2",
    montoCop: 200_000n,
    estadoSecop: "Pagado",
    fechaReal: "2026-09-11",
    tieneFacturaPositiva: true,
    todasFacturasConFecha: false,
    fechaMinimaFacturaContrato: "2026-09-22",
    facturadoHastaFechaCop: 0n,
    tieneFacturaHastaFecha: false,
    facturadoTotalContratoCop: 1_000_000n,
    pagadoPrevioHastaFechaCop: 0n,
    pagadoPrevioTotalCop: 0n,
  });
  expect(sinFacturaPorFecha).toHaveLength(1);
  expect(sinFacturaPorFecha[0]).toMatchObject({
    nivel: "revision",
    codigo: "PAGO_SIN_FACTURA",
  });
  expect(sinFacturaPorFecha[0].mensaje).toContain("2026-09-11");
  expect(sinFacturaPorFecha[0].mensaje).toContain("2026-09-22");

  const superaPorFecha = evaluarPagoSecop({
    clavePago: "pago_secop:CO1.PCCNTR.2:2026-10-05:700000:1",
    contratoId: "CO1.PCCNTR.2",
    montoCop: 700_000n,
    estadoSecop: "Pagado",
    fechaReal: "2026-10-05",
    tieneFacturaPositiva: true,
    todasFacturasConFecha: true,
    fechaMinimaFacturaContrato: "2026-10-01",
    facturadoHastaFechaCop: 1_000_000n,
    tieneFacturaHastaFecha: true,
    facturadoTotalContratoCop: 2_000_000n,
    pagadoPrevioHastaFechaCop: 500_000n,
    pagadoPrevioTotalCop: 500_000n,
  });
  expect(superaPorFecha).toHaveLength(1);
  expect(superaPorFecha[0]).toMatchObject({
    nivel: "revision",
    codigo: "PAGADO_SUPERA_FACTURADO",
    datos: { corteEvaluacion: "por_fecha" },
  });

  // Planeados (Aprobado sin fechaReal) y Rechazados no emiten alertas de pago ejecutado
  expect(
    evaluarPagoSecop({
      clavePago: "pago_secop:CO1.PCCNTR.2:sin-fecha:700000:2",
      contratoId: "CO1.PCCNTR.2",
      montoCop: 700_000n,
      estadoSecop: "Aprobado",
      fechaReal: null,
      tieneFacturaPositiva: false,
      todasFacturasConFecha: true,
      fechaMinimaFacturaContrato: null,
      facturadoHastaFechaCop: 0n,
      tieneFacturaHastaFecha: false,
      facturadoTotalContratoCop: 0n,
      pagadoPrevioHastaFechaCop: 0n,
      pagadoPrevioTotalCop: 0n,
    }),
  ).toEqual([]);
  expect(
    evaluarPagoSecop({
      clavePago: "pago_secop:CO1.PCCNTR.2:2026-10-05:700000:3",
      contratoId: "CO1.PCCNTR.2",
      montoCop: 700_000n,
      estadoSecop: "Rechazado",
      fechaReal: "2026-10-05",
      tieneFacturaPositiva: false,
      todasFacturasConFecha: true,
      fechaMinimaFacturaContrato: null,
      facturadoHastaFechaCop: 0n,
      tieneFacturaHastaFecha: false,
      facturadoTotalContratoCop: 0n,
      pagadoPrevioHastaFechaCop: 0n,
      pagadoPrevioTotalCop: 0n,
    }),
  ).toEqual([]);
});

test("evaluarPagoSecop usa el techo de clases distintas cuando los montos perdieron su clase por fechas distintas (150 vs 100 alerta 50; 90 no alerta)", () => {
  const base = {
    clavePago: "pago_secop:CO1.PCCNTR.CLASE.PAGO:2026-09-20:150:1",
    contratoId: "CO1.PCCNTR.CLASE.PAGO",
    estadoSecop: "Pagado",
    fechaReal: "2026-09-20",
    tieneFacturaPositiva: true,
    todasFacturasConFecha: false,
    fechaMinimaFacturaContrato: "2026-09-01",
    facturadoHastaFechaCop: 0n,
    tieneFacturaHastaFecha: false,
    // Suma cruda de dos filas sin clase sería 200, pero la clase única vale 100
    facturadoTotalContratoCop: 200n,
    facturadoClasesDistintasContratoCop: 100n,
    pagadoPrevioHastaFechaCop: 0n,
    pagadoPrevioTotalCop: 0n,
  };
  const alerta = evaluarPagoSecop({ ...base, montoCop: 150n });
  expect(alerta).toHaveLength(1);
  expect(alerta[0]).toMatchObject({
    nivel: "revision",
    codigo: "PAGADO_SUPERA_FACTURADO",
    datos: { facturadoCop: "100", pagadoCop: "150", diferenciaCop: "50" },
  });

  expect(evaluarPagoSecop({ ...base, montoCop: 90n })).toEqual([]);
});
