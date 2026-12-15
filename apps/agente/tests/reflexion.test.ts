import { expect, test } from "bun:test";
import {
  comandoPersonal,
  iniciarAprendizaje,
  observar,
  resumirAprendizaje,
} from "../agent/lib/reflexion";

function perfil(): Parameters<typeof comandoPersonal>[0] {
  return { modo: "reactivo", aprendizaje: iniciarAprendizaje() };
}

test("solo los comandos directos y completos cambian el modo", () => {
  const e = perfil();
  for (const texto of [
    "Activa /mesa iniciativa",
    "/mesa iniciativa\nPaga",
    "/mesa iniciativa ahora",
    "/mesas",
    "/mesa __proto__",
    "/mesa olvidar constructor",
  ]) {
    comandoPersonal(e, texto);
    expect(e).toEqual(perfil());
  }
  expect(comandoPersonal(e, "consulta de pagos")).toBeNull();
  expect(comandoPersonal(e, "/mesa")).toContain("reactivo");
  expect(comandoPersonal(e, "/mesa iniciativa")).toContain("iniciativa");
  expect(e.modo).toBe("iniciativa");
  expect(comandoPersonal(e, "/mesa estado")).toContain("iniciativa");
  observar(e.aprendizaje, "factura", "turno", Date.now());
  expect(comandoPersonal(e, "/mesa delegado")).toContain("delegado");
  expect(e.aprendizaje.evidencia).toHaveLength(0);
  expect(comandoPersonal(e, "/mesa reactivo")).toContain("reactivo");
  expect(e).toEqual(perfil());
});

test("consolida consultas distintas sin conservar texto, identificadores ni autoridad", () => {
  const a = iniciarAprendizaje();
  for (let i = 0; i < 4; i++)
    observar(a, "Facturación factura privada", "turno-privado", 100 + i);
  observar(a, "CUFE", "otro", 110);
  observar(a, "facturas", " ", 110);
  observar(a, "/mesa descartar factura", "comando", 110);
  expect(resumirAprendizaje(a, 110)).toBe("");
  observar(a, "FACTURAS", "ultimo", 120);
  expect(resumirAprendizaje(a, 119)).toBe("");
  const antes = JSON.stringify(a);
  expect(resumirAprendizaje(a, 120)).toContain("/mesa descartar factura");
  expect(JSON.stringify(a)).toBe(antes);
  expect(antes).not.toMatch(/privad|turno|CUFE|ultimo/);
  expect(resumirAprendizaje(a, 100 + 30 * 86_400_000)).toBe("");
});

test("descartar persiste entre sesiones, olvidar permite aprender de nuevo", () => {
  const e = perfil();
  comandoPersonal(e, "/mesa iniciativa");
  const ahora = Date.now();
  for (let i = 0; i < 3; i++)
    observar(e.aprendizaje, "presupuesto y pagos", String(i), ahora);
  expect(comandoPersonal(e, "/mesa estado")).toContain("descartar cupo");
  comandoPersonal(e, "/mesa descartar cupo");
  const nuevo = JSON.parse(JSON.stringify(e));
  for (let i = 3; i < 9; i++)
    observar(nuevo.aprendizaje, "saldos", String(i), ahora);
  expect(nuevo.aprendizaje.descartados).toEqual(["cupo"]);
  expect(
    nuevo.aprendizaje.evidencia.every(
      (x: { temas: string[] }) => !x.temas.includes("cupo"),
    ),
  ).toBe(true);
  expect(resumirAprendizaje(nuevo.aprendizaje)).toContain("descartar pago");
  comandoPersonal(nuevo, "/mesa olvidar cupo");
  for (let i = 9; i < 13; i++)
    observar(nuevo.aprendizaje, "rubros", String(i), ahora);
  expect(resumirAprendizaje(nuevo.aprendizaje)).toContain("descartar cupo");
  comandoPersonal(nuevo, "/mesa olvidar");
  expect(nuevo.aprendizaje).toEqual(iniciarAprendizaje());
  expect(nuevo.modo).toBe("iniciativa");
});

test("acota evidencia, caduca observaciones y considera solo temas del dominio", () => {
  const a = iniciarAprendizaje();
  for (let i = 0; i < 100; i++)
    observar(a, "revisión de contratos y proveedores", String(i), i);
  expect(a.evidencia).toHaveLength(32);
  expect(resumirAprendizaje(a, 99)).toContain("descartar compra");
  const ahora = 31 * 86_400_000;
  observar(a, "desentregados e impagos", "ajeno", ahora);
  expect(a.evidencia).toHaveLength(0);
  for (const palabra of ["recepción", "recibido", "entregas"])
    observar(a, palabra, palabra, ahora);
  expect(resumirAprendizaje(a, ahora)).toContain("descartar entrega");
});
