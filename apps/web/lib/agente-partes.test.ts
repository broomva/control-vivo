import { afterAll, beforeAll, expect, test } from "bun:test";
import { conTransaccion } from "@control-vivo/kernel";
import {
  type BaseDePrueba,
  prepararBaseDePrueba,
} from "../../../packages/kernel/src/pruebas";
import { type ContextoAgente, responderAgente } from "./agente/responder";

const ctx: ContextoAgente = {
  urlBase: "https://control-vivo.example",
  atlas: async () => null,
};

let base: BaseDePrueba;
let espacio: string;

beforeAll(async () => {
  base = await prepararBaseDePrueba();
  espacio = await base.crearWorkspace("Fondo privacidad partes");
  await conTransaccion(async (tx) => {
    await tx.query(
      `with publico as (
         insert into actores (workspace_id, nombre, tipo, nit)
         values ($1, 'Alcaldía de Prueba', 'publico', '800100524-1') returning id
       ), oculto1 as (
         insert into actores (workspace_id, nombre, tipo, nit)
         values ($1, 'C.C. 00000001', 'privado', '990000001-1') returning id
       ), oculto2 as (
         insert into actores (workspace_id, nombre, tipo, nit)
         values ($1, '00000002', 'privado', '990000002-1') returning id
       ), rubro as (
         insert into rubros (workspace_id, codigo, nombre, frente, urgencia, tope_bps)
         values ($1, 'AGUA', 'Agua', 'Atención', 1, 10000) returning id
       ), c1 as (
         insert into compromisos_presupuesto (workspace_id, actor_id, monto_cop, soporte, estado)
         select $1, id, 500000, 'soporte-1', 'vigente' from publico
       ), c2 as (
         insert into compromisos_presupuesto (workspace_id, actor_id, monto_cop, soporte, estado)
         select $1, id, 200000, 'soporte-2', 'vigente' from oculto1
       ), c3 as (
         insert into compromisos_presupuesto (workspace_id, actor_id, monto_cop, soporte, estado)
         select $1, id, 300000, 'soporte-3', 'vigente' from oculto2
       ), prov_real as (
         insert into proveedores (workspace_id, nit, razon_social, fecha_constitucion,
           actividad_ciiu, estado, monto_maximo_cop, verificacion)
         values ($1, '990011001-1', 'Ana María López', '2020-01-01', '3600',
           'precalificado', 100000, '{"tipoPersona":"natural"}') returning id
       ), prov_cc as (
         insert into proveedores (workspace_id, nit, razon_social, fecha_constitucion,
           actividad_ciiu, estado, monto_maximo_cop, verificacion)
         values ($1, '990011002-1', 'CC 1098765432', '2020-01-01', '3600',
           'precalificado', 100000, '{"tipoPersona":"natural"}') returning id
       ), prov_secop as (
         insert into proveedores (workspace_id, nit, razon_social, fecha_constitucion,
           actividad_ciiu, estado, monto_maximo_cop, verificacion)
         values ($1, '990011003-1', 'secop-987654', '2020-01-01', '3600',
           'precalificado', 100000, '{"tipoPersona":"natural"}') returning id
       )
       insert into asignaciones (workspace_id, rubro_id, actor_id, proveedor_id,
         concepto, municipio, monto_cop, estado, solicitada_por)
       select $1, rubro.id, publico.id, prov_real.id, 'Agua', 'Lunalta', 50000,
         'apartada', 'prueba' from publico, rubro, prov_real`,
      [espacio],
    );
    return { confirmar: true, valor: undefined };
  });
}, 60000);

afterAll(async () => {
  await base?.cerrar();
});

test("resumen omite aportantes con nombre no publicable sin agruparlos bajo Nombre reservado", async () => {
  const respuesta = await responderAgente(ctx, {
    workspaceId: espacio,
    rol: "publico",
    plan: { intencion: "resumen", parametros: {} },
  });
  expect(respuesta.cuerpo).toContain("Alcaldía de Prueba");
  expect(respuesta.cuerpo).not.toContain("Nombre reservado");
  expect(respuesta.cuerpo).not.toContain("Persona natural");
  expect(respuesta.cuerpo).not.toContain("00000001");
  expect(respuesta.cuerpo).not.toContain("00000002");
});

test("búsqueda de proveedor no devuelve partes ocultas ante consultas de etiqueta neutra y conserva nombres reales", async () => {
  for (const consulta of ["persona", "reservado", "1098765432", "987654"]) {
    const respuesta = await responderAgente(ctx, {
      workspaceId: espacio,
      rol: "publico",
      plan: { intencion: "proveedor", parametros: { consulta } },
    });
    expect(respuesta.cuerpo).not.toContain("Persona natural");
    expect(respuesta.cuerpo).not.toContain("Nombre reservado");
    expect(respuesta.cuerpo).not.toContain("1098765432");
    expect(respuesta.cuerpo).not.toContain("987654");
    expect(respuesta.cuerpo).toContain(
      "Ningún proveedor registrado coincide con la búsqueda.",
    );
  }

  const real = await responderAgente(ctx, {
    workspaceId: espacio,
    rol: "publico",
    plan: { intencion: "proveedor", parametros: { consulta: "Ana María" } },
  });
  expect(real.cuerpo).toContain("Ana María López");
});
