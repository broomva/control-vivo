import { expect, test } from "bun:test";
import type { Sesion } from "@/lib/sesion";
import { identidadCuenta } from "./cuenta";

const sesion: Sesion = {
  usuario: { id: "cuenta", rol: "auditor" },
  workspaceId: "espacio",
  nombre: "auditor",
  procedencia: "navegador",
};
const cuenta = { id: sesion.usuario.id, email: "lectura@example.invalid" };

test("el correo reemplaza un rol duplicado o un documento en el nombre", async () => {
  for (const nombre of [
    "auditor",
    " Auditoría ",
    "AUDITORIA",
    "000.000.000-0",
    "",
  ]) {
    expect(
      await identidadCuenta({ ...sesion, nombre }, async () => cuenta),
    ).toEqual({
      nombre: cuenta.email,
      etiqueta: "Auditoría",
    });
  }
});

test("una cuenta con nombre propio o de evaluación conserva su nombre sin consultar el correo", async () => {
  for (const nombre of ["Evaluación (solo lectura)", "Cuenta de revisión"]) {
    expect(
      await identidadCuenta({ ...sesion, nombre }, async () => {
        throw new Error("No se requiere el correo");
      }),
    ).toEqual({ nombre, etiqueta: "Auditoría" });
  }
});

test("la cabecera no muestra el correo de otra cuenta ni lo consulta sin sesión de navegador", async () => {
  expect(
    (await identidadCuenta(sesion, async () => ({ ...cuenta, id: "otra" })))
      .nombre,
  ).toBe("");
  expect(
    await identidadCuenta({ ...sesion, procedencia: "demo" }, async () => {
      throw new Error("Sin cuenta");
    }),
  ).toEqual({ nombre: "", etiqueta: "Auditoría" });
});
