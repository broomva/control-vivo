/**
 * Casos del carril de QA para facturas repetidas (T5, T5b y T5c de
 * docs/casos/resultados-esperados.md). Cada variante cambia un solo campo
 * frente a la primera factura: el número con otro formato, el valor, la
 * fecha o las mayúsculas. Todas deben bloquearse como FACTURA_DUPLICADA.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { ResultadoAccion } from "@control-vivo/ontology";
import { conTransaccion, ejecutar } from "../../index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../pruebas";

let base: BaseDePrueba;
const espera = 60_000;
beforeAll(async () => {
  base = await prepararBaseDePrueba();
}, espera);
afterAll(async () => {
  await base.cerrar();
}, espera);

const proveedor = {
  nit: "900123456-8",
  razonSocial: "Colchones del Alba S.A.S.",
  actividadCiiu: "1399",
  fechaConstitucion: "2015-02-10",
  representanteLegal: "Lía del Alba",
  beneficiariosFinales: ["Noel del Alba"],
  contratosPrevios: 4,
};

function accion(workspaceId: string, actionId: string, payload: unknown) {
  return ejecutar({
    workspaceId,
    actionId,
    payload,
    usuario: { rol: "ordenador", id: "ordenador" },
    mode: "commit",
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
  });
}

/** Una asignación contratada con espacio para varias facturas. */
async function contrato() {
  const workspaceId = await base.crearWorkspace();
  const inscrito = await accion(workspaceId, "proveedor.inscribir", proveedor);
  const asignacionId = await conTransaccion(async (tx) => {
    await tx.query(
      "update workspaces set total_comprometido_cop = 10000000 where id = $1",
      [workspaceId],
    );
    const {
      rows: [fila],
    } = await tx.query<{ id: string }>(
      `with actor as (
         insert into actores (workspace_id,nombre,tipo,nit) values ($1,'Fondo del Alba','publico','900123455-0') returning id
       ), rubro as (
         insert into rubros (workspace_id,codigo,nombre,frente,urgencia,tope_bps,contratada_cop)
         values ($1,'AYUDA_NO_ALIMENTARIA','Prueba','Emergencia',2,10000,10000000) returning id
       )
       insert into asignaciones (workspace_id,rubro_id,actor_id,proveedor_id,concepto,municipio,cantidad,monto_cop,estado,solicitada_por)
       select $1,rubro.id,actor.id,$2,'Colchonetas','Villa Alba',30,10000000,'contratada','solicitante' from actor,rubro returning id`,
      [workspaceId, inscrito.datos.proveedorId],
    );
    return { confirmar: true, valor: fila.id };
  });
  let cufe = 0;
  return (cambios: { numero: string; montoCop?: string; fecha?: string }) =>
    accion(workspaceId, "factura.registrar", {
      asignacionId,
      nitEmisor: proveedor.nit,
      cufe: (cufe++).toString(16).padStart(96, "a"),
      montoCop: "2250000",
      fecha: "2026-12-10",
      ...cambios,
    });
}

function duplicada(resultado: ResultadoAccion) {
  expect(resultado.decision).toBe("bloqueado");
  expect(resultado.alertas).toMatchObject([
    { nivel: "bloqueo", codigo: "FACTURA_DUPLICADA" },
  ]);
}

const variantes: [
  string,
  { numero: string; montoCop?: string; fecha?: string },
][] = [
  ["T5: mismo número, valor + $1", { numero: "FE-0123", montoCop: "2250001" }],
  ["T5b: «FE 123», mismo valor", { numero: "FE 123" }],
  ["T5c: «FE 123», valor + $1", { numero: "FE 123", montoCop: "2250001" }],
  ["T5c: «FE 123», 30 días después", { numero: "FE 123", fecha: "2027-01-09" }],
  ["T5c: «fe0123» en minúsculas y sin guion", { numero: "fe0123" }],
  ["T5c: «FE-00123» con más ceros", { numero: "FE-00123", montoCop: "1" }],
];

for (const [nombre, segunda] of variantes) {
  test(
    `${nombre} se bloquea como FACTURA_DUPLICADA`,
    async () => {
      const facturar = await contrato();
      const primera = await facturar({ numero: "FE-0123" });
      expect(primera.decision).not.toBe("bloqueado");
      duplicada(await facturar(segunda));
    },
    espera,
  );
}

test(
  "control: «FE-0124» es otra factura y no se bloquea como duplicada",
  async () => {
    const facturar = await contrato();
    await facturar({ numero: "FE-0123" });
    const otra = await facturar({ numero: "FE-0124", montoCop: "1000" });
    expect(otra.alertas.map((a) => a.codigo)).not.toContain(
      "FACTURA_DUPLICADA",
    );
  },
  espera,
);
