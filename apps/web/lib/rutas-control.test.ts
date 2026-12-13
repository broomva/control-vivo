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
