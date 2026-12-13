import { expect, test } from "bun:test";
import {
  actividadAfinARubro,
  actividadDeOtraSeccion,
  alertaActividadProveedor,
  bloqueoPorEstadoProveedor,
  cufeValido,
  digitoVerificacionNit,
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
