import { expect, test } from "bun:test";
import reproduccion from "../public/datos/sismo/reproduccion.json";
import { POR_CODIGO, redactarSolicitud, rutasSugeridas } from "./rutas-control";
import { CONDICIONES } from "./vista";

test("cada condición y cada alerta reproducida tiene rutas y comienza por pedir documentos", () => {
  const codigos = new Set([
    ...Object.keys(CONDICIONES),
    ...reproduccion.porAlerta.map((a) => a.codigo),
  ]);
  for (const codigo of codigos) {
    expect(Object.hasOwn(POR_CODIGO, codigo)).toBe(true);
    expect(rutasSugeridas(codigo)[0].id).toBe("peticion");
  }
  expect(rutasSugeridas("desconocida").map((r) => r.id)).toEqual(["peticion"]);
});

test("la solicitud identifica el expediente, pide los documentos y conserva el hecho sin acusaciones", () => {
  const contrato = {
    id: "EXP-42",
    entidad: "Entidad contratante de prueba",
    url: "https://www.contratos.gov.co/consulta/EXP-42",
  };
  for (const hecho of Object.values(CONDICIONES)) {
    const texto = redactarSolicitud({ hecho }, contrato);
    for (const dato of [
      contrato.id,
      contrato.entidad,
      contrato.url,
      hecho,
      "cotizaciones",
      "anexos escaneados",
      "informes de supervisión",
      "Ley 1755 de 2015",
      "10 días hábiles",
      "Nombre: ____",
      "Contacto para recibir la respuesta: ____",
    ])
      expect(texto).toContain(dato);
    expect(texto).not.toMatch(/irregular|sospechoso|fraude|corrupción|delito/i);
  }
});

test("conserva espacios para el expediente ausente y omite documentos usados como nombre", () => {
  const alerta = { hecho: CONDICIONES.SIN_RECIBIDO };
  expect(redactarSolicitud(alerta)).toContain(
    "Contrato: ________________\nEnlace SECOP: ________________",
  );
  const texto = redactarSolicitud(alerta, {
    id: "EXP-42",
    entidad: "12.345-6",
    url: "https://example.org/",
  });
  expect(texto).not.toContain("12.345");
  expect(texto).not.toContain("example.org");
});

test.each([
  [
    "12000 unidades de las 15000 previstas",
    "12000 unidades de las 15000 previstas",
  ],
  ["$1 500 000", "$1 500 000"],
  ["COP 1\u00a0500\u00a0000", "COP 1\u00a0500\u00a0000"],
  ["C.C. 1.234.567 de Bogotá", "C.C. [número omitido] de Bogotá"],
  ["NIT 900123456", "NIT [número omitido]"],
  [
    "Cédula de ciudadanía número 12345678 registrada",
    "Cédula de ciudadanía número [número omitido] registrada",
  ],
  ["Unidades entregadas: 12000.", "Unidades entregadas: 12000."],
  ["cedula 12345678 vigente", "cedula [número omitido] vigente"],
  ["identificacion 12345678", "identificacion [número omitido]"],
  ["C.E. 12345678", "C.E. [número omitido]"],
  ["T.I. 12345678", "T.I. [número omitido]"],
  [
    "Se recibieron 12000 de 15000 unidades.",
    "Se recibieron 12000 de 15000 unidades.",
  ],
  ["$ 12.345.678", "$ 12.345.678"],
  ["12345", "12345"],
  ["123456", "123456"],
  ["123456 unidades", "123456 unidades"],
  ["Documento 12.34.5678", "Documento [número omitido]"],
  ["Documento 12/34/5678", "Documento [número omitido]"],
  ["Documento 32/12/2026", "Documento [número omitido]"],
  ["Documento 2101-12-13", "Documento [número omitido]"],
  ["Saldo en pesos: 1.500.000.", "Saldo en pesos: 1.500.000."],
  ["1.500.000 pesos", "1.500.000 pesos"],
  ["COP 1.500.000", "COP 1.500.000"],
  ["Peso: 1500000", "Peso: 1500000"],
  ["1500000: $", "1500000: $"],
  ["cédula 1.500.000.000", "cédula [número omitido]"],
  ["pesos de la cédula 12345678", "pesos de la cédula [número omitido]"],
  ["$ 1.500.000", "$ 1.500.000"],
  ["1.500.000 COP", "1.500.000 COP"],
  ["COP12000", "COP12000"],
  ["US$\u00a012345", "US$\u00a012345"],
  ["12000 pesos", "12000 pesos"],
  ["12000 millones", "12000 millones"],
  ["cédula 12345678", "cédula [número omitido]"],
  ["C.C. 12.345.678", "C.C. [número omitido]"],
  ["Cédula (12.345.678)", "Cédula ([número omitido])"],
  ["cc 12 345 678", "cc [número omitido]"],
  ["Documento ١٢٣٤٥٦", "Documento [número omitido]"],
  ["Documento １２，３／４（５６）", "Documento [número omitido]）"],
  ["12\u00a0345", "12\u00a0345"],
  [
    "La factura del expediente CO1.PCCNTR.1234567 está pendiente.",
    "La factura del expediente CO1.PCCNTR.1234567 está pendiente.",
  ],
  ["Documento: 2026-09-22T10:00:00Z", "Documento: 2026-09-22T10:00:00Z"],
  [
    "Fecha: 2026-09-22T10:00:00.123456-05:00",
    "Fecha: 2026-09-22T10:00:00.123456-05:00",
  ],
  ["Saldo: 1.500.000.", "Saldo: 1.500.000."],
  ["15-09-2026", "15-09-2026"],
  ["15.09.2026", "15.09.2026"],
  ["2026-09-15", "2026-09-15"],
  ["2026-12-13 y 13/12/2026", "2026-12-13 y 13/12/2026"],
])("protege el hecho completo: %s", (hecho, esperado) => {
  expect(redactarSolicitud({ hecho })).toContain(
    `Hecho que deseo revisar: ${esperado}\n`,
  );
});

test("respeta las referencias enlazadas y deja en blanco el destinatario que contiene un documento", () => {
  const contrato = {
    id: "EXP-123456",
    url: "https://www.contratos.gov.co/?noticeUID=PROC-87654321",
    entidad: "C.C. 12.345.678",
  };
  const texto = redactarSolicitud(
    { hecho: "EXP-123456 fue publicado en PROC-87654321." },
    contrato,
  );
  expect(texto.split("\n")[0]).toBe(
    "A la entidad contratante: ________________",
  );
  expect(texto).toContain("EXP-123456 fue publicado en PROC-87654321.");
  expect(texto).toContain(contrato.url);
  expect(texto).not.toContain("12.345.678");
});
