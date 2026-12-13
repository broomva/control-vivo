import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { buscarAccion } from "@control-vivo/ontology";
import { juridicaVerificable, publicarComprobante } from "./agente";

test("solo el servicio verifica por id y fuente cerrada", () => {
  const accion = buscarAccion("agente.verificar");
  expect(accion?.roles).toEqual(["service_agent"]);
  const entrada = { proveedorId: randomUUID(), fuente: "rues" };
  expect(accion?.entrada.safeParse(entrada).success).toBe(true);
  for (const extra of [
    { nit: "123" },
    { cufe: "privado" },
    { proveedorId: "texto" },
    { fuente: "otra" },
  ]) {
    expect(accion?.entrada.safeParse({ ...entrada, ...extra }).success).toBe(
      false,
    );
  }
});

test("exige declaración inequívoca o inscripción acreditada de la reproducción", () => {
  const p = {
    id: randomUUID(),
    nit: "900123456-8",
    reproducida: false,
    verificacion: { tipoPersona: null },
  };
  expect(juridicaVerificable(p)).toBe(false);
  expect(juridicaVerificable({ ...p, reproducida: true })).toBe(true);
  expect(
    juridicaVerificable({ ...p, verificacion: { tipoPersona: "juridica" } }),
  ).toBe(true);
  for (const verificacion of [
    { tipoPersona: "natural" },
    { tipoPersona: "juridica", tipo: "natural" },
    { esPersonaJuridica: false },
    null,
  ]) {
    expect(juridicaVerificable({ ...p, reproducida: true, verificacion })).toBe(
      false,
    );
  }
  expect(juridicaVerificable({ ...p, nit: "123", reproducida: true })).toBe(
    false,
  );
});

test("solo expone hechos cerrados del comprobante, incluso al leer caché", () => {
  const datos = {
    sanciones: 3,
    antecedentes: false,
    razonSocial: "privado",
    related_parties: [{ name: "privado" }],
    telefono: "privado",
    correo: "privado",
    direccion: "privado",
    estadoRues: "privado",
  };
  const salida = publicarComprobante({
    fuente: "secop_sanciones",
    origen: "croma",
    cache: true,
    solicitadoEn: "2026-12-13T10:00:00Z",
    estado: "encontrado",
    datos,
    hash: "privado",
  });
  expect(salida).toMatchObject({ sanciones: 3, cache: true });
  expect(JSON.stringify(salida)).not.toContain("privado");
});
