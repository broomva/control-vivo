import { afterAll, beforeAll, expect, test } from "bun:test";
import { conTransaccion } from "../db";
import { type BaseDePrueba, prepararBaseDePrueba } from "../pruebas";
import { leerConstancia } from "./constancia";

let base: BaseDePrueba;

beforeAll(async () => {
  base = await prepararBaseDePrueba();
}, 60000);

afterAll(async () => {
  await base?.cerrar();
});

const MUESTRAS_DOCUMENTO = [
  "CC 1098765432",
  "C.C. 1.098.765.432",
  "NIT 900.123.456-7",
  "Juan Perez CC 12345678",
  "secop-123456",
  "١٢٣٤٥٦٧٨",
];

test("leerConstancia filtra nombres con números de documento mediante partePublica y conserva nombres reales", async () => {
  const espacio = await base.crearWorkspace("Constancia privacidad");
  const actorId = await conTransaccion(async (tx) => {
    const {
      rows: [ids],
    } = await tx.query<{ actor_id: string; rubro_id: string }>(
      `with a as (
         insert into actores (workspace_id, nombre, tipo, nit)
         values ($1, 'Fondo Ciudadano de Prueba', 'publico', '800100524-1') returning id
       ), r as (
         insert into rubros (workspace_id, codigo, nombre, frente, urgencia, tope_bps)
         values ($1, 'AGUA', 'Agua', 'Atención', 1, 10000) returning id
       ), c as (
         insert into compromisos_presupuesto (workspace_id, actor_id, monto_cop, soporte, estado)
         select $1, a.id, 1000000, 'soporte-1', 'vigente' from a
       )
       select a.id as actor_id, r.id as rubro_id from a, r`,
      [espacio],
    );

    const nombres = [...MUESTRAS_DOCUMENTO, "Constructora 2020 SAS"];
    for (let i = 0; i < nombres.length; i++) {
      const nit = `90199950${i}-1`;
      await tx.query(
        `with p as (
           insert into proveedores (workspace_id, nit, razon_social, fecha_constitucion,
             actividad_ciiu, estado, monto_maximo_cop, verificacion)
           values ($1, $2, $3, '2020-01-01', '3600', 'precalificado', 100000, '{"tipoPersona":"natural"}')
           returning id
         )
         insert into asignaciones (workspace_id, rubro_id, actor_id, proveedor_id,
           concepto, municipio, monto_cop, estado, solicitada_por)
         select $1, $4, $5, p.id, 'Agua', 'CALI', 10000, 'apartada', 'prueba' from p`,
        [espacio, nit, nombres[i], ids.rubro_id, ids.actor_id],
      );
    }

    return { confirmar: true, valor: ids.actor_id };
  });

  const constancia = await leerConstancia(espacio, actorId, {
    conAsignaciones: true,
  });
  expect(constancia).not.toBeNull();
  const publicados = (constancia?.asignaciones ?? []).map(
    (a) => a.proveedorNombre,
  );
  for (const muestra of MUESTRAS_DOCUMENTO) {
    expect(publicados).not.toContain(muestra);
  }
  expect(publicados.filter((n) => n === "")).toHaveLength(
    MUESTRAS_DOCUMENTO.length,
  );
  expect(publicados).toContain("Constructora 2020 SAS");
});
