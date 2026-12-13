import { afterAll, beforeAll, expect, test } from "bun:test";
import { digitoVerificacionNit, type Rol } from "@control-vivo/ontology";
import { Validator } from "jsonschema";
import {
  conLectura,
  conTransaccion,
  ejecutar,
  leerPaqueteOcds,
  leerPartes,
  leerTablero,
  simulado,
} from "../index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../pruebas";
import paquete from "./tests/fixtures/ocds/release-package-schema.json";
import entrega from "./tests/fixtures/ocds/release-schema.json";

const uri = "https://example.org/api/publico/ocds";
const codigo = "RUBRO-INTERNO-RESERVADO";
const libre = "Texto privado de prueba";
const proveedores = [
  ["990082001", "Compras Niebla Natural", "natural"],
  ["990082002", "Suministros Sin Declarar", undefined],
  ["990082003", "Raciones de Lunalta S.A.S.", "juridica"],
  ["990082004", "Nombre Contradictorio", "juridica"],
] as const;
const nit = (n: string) => `${n}-${digitoVerificacionNit(n)}`;
const privados = [libre];
let base: BaseDePrueba;
let ws: string;
let texto: string;
let datos: NonNullable<Awaited<ReturnType<typeof leerPaqueteOcds>>>;

async function accion(rol: Rol, actionId: string, payload: unknown) {
  const r = await ejecutar(
    {
      workspaceId: ws,
      usuario: { rol, id: rol },
      actionId,
      payload,
      mode: "commit",
      idempotencyKey: llaveDePrueba(crypto.randomUUID()),
    },
    simulado,
  );
  if (r.decision === "bloqueado")
    throw new Error(`${actionId}: ${JSON.stringify(r.alertas)}`);
  return r.datos;
}

beforeAll(async () => {
  base = await prepararBaseDePrueba();
  ws = await base.crearWorkspace();
  // El último proveedor también figura como actor privado en el mismo espacio.
  const { actorId } = await accion("coordinador", "actor.registrar", {
    nombre: "Comprador privado",
    tipo: "privado",
    nit: nit(proveedores[3][0]),
  });
  privados.push(String(actorId));
  await accion("coordinador", "presupuesto.comprometer", {
    actorId,
    montoCop: "10000000",
    soporte: libre,
  });
  const { rubroId } = await accion("coordinador", "rubro.crear", {
    codigo,
    nombre: "Alimentos de emergencia",
    frente: libre,
    urgencia: 1,
    pisoBps: 0,
  });
  await accion("coordinador", "topes.definir", {
    motivo: libre,
    reparto: [{ rubroId, bps: 10000 }],
  });
  for (const [i, [numero, razonSocial, tipoPersona]] of proveedores.entries()) {
    const { proveedorId } = await accion("ordenador", "proveedor.inscribir", {
      nit: nit(numero),
      razonSocial,
      tipoPersona,
      actividadCiiu: "3600",
      fechaConstitucion: "2010-01-01",
      contratosPrevios: 4,
      representanteLegal: libre,
      beneficiariosFinales: [libre],
    });
    privados.push(numero, String(proveedorId));

    const { asignacionId } = await accion("ordenador", "asignacion.crear", {
      rubroId,
      actorId,
      proveedorId,
      municipio: libre,
      montoCop: "1000001",
      concepto: i === 0 ? "AHU01 2 arroz bolsa 500 gramos" : libre,
    });
    if (i === 1) continue;
    if (i === 3) {
      await accion("coordinador", "asignacion.anular", {
        asignacionId,
        motivo: libre,
      });
      continue;
    }
    await accion("aprobador", "asignacion.aprobar", { asignacionId });
    if (i !== 0) continue;
    const { facturaId } = await accion("ordenador", "factura.registrar", {
      asignacionId,
      nitEmisor: nit(numero),
      numero: "RESERVADA-37",
      cufe: "c".repeat(96),
      montoCop: "1000001",
      fecha: "2026-03-01",
    });
    for (const cantidadRecibida of ["1", "2"]) {
      await accion("receptor", "recibido.registrar", {
        asignacionId,
        cantidadEsperada: "3",
        cantidadRecibida,
        receptor: libre,
        canal: "web",
        evidencia: { nota: libre },
      });
      await accion("aprobador", "pago.girar", { facturaId });
    }
  }
  const resultado = await leerPaqueteOcds(ws, uri);
  if (!resultado) throw new Error("Falta el paquete");
  datos = resultado;
  texto = JSON.stringify(datos);
});

afterAll(async () => {
  await base.cerrar();
});

test("valida el JSON publicado contra el esquema oficial de paquete y entregas OCDS 1.1.5", () => {
  const validador = new Validator();
  validador.addSchema(entrega);
  const resultado = validador.validate(JSON.parse(texto), paquete);
  expect(resultado.errors.map((e) => e.stack)).toEqual([]);
  expect(datos.publisher.name).toBe("Control Vivo");
  expect(datos.version).toBe("1.1");
  expect(datos.releases).toHaveLength(proveedores.length);
});

test("nombres sin documentos, incluso sin declaración o con contradicción", () => {
  for (const dato of [...privados, "RESERVADA-37", "c".repeat(96)])
    expect(texto).not.toContain(dato);
  expect(texto).toContain(proveedores[2][1]);
  for (const r of datos.releases) {
    const [comprador, proveedor] = r.parties;
    expect(comprador).toEqual({
      ...r.buyer,
      roles: ["buyer"],
      name: "Comprador privado",
    });
    expect(proveedor.id).toBe(r.awards[0].suppliers[0].id);
    expect(proveedores.some((p) => p[1] === proveedor.name)).toBe(true);
  }
});

test("solo nombres públicos del rubro y catálogo, sin código ni concepto libre", () => {
  expect(texto).not.toContain(codigo);
  expect(texto).toContain("Alimentos de emergencia");
  expect(texto).toContain("arroz en bolsa de 500 g");
  expect(texto).not.toContain("AHU01");
});

test("totales de contratos y giros coinciden con leerTablero", async () => {
  const tablero = await leerTablero(ws);
  if (!tablero) throw new Error("Falta el tablero");
  const contratos = datos.releases.flatMap((r) => r.contracts ?? []);
  const giros = contratos.flatMap((c) => c.implementation?.transactions ?? []);
  const suma = (filas: typeof contratos | typeof giros) =>
    filas.reduce((total, f) => total + BigInt(f.value.amount.rawJSON), 0n);
  const pagado = tablero.rubros.reduce((s, r) => s + BigInt(r.pagadaCop), 0n);
  const saldo = tablero.rubros.reduce(
    (s, r) => s + BigInt(r.contratadaCop),
    0n,
  );
  expect(pagado).toBeGreaterThan(0n);
  expect(suma(contratos)).toBe(saldo + pagado);
  expect(suma(giros)).toBe(pagado);
  expect(giros).toHaveLength(2);
  expect(
    contratos.flatMap((c) => c.implementation?.milestones ?? []),
  ).toHaveLength(3);
  for (const r of datos.releases) {
    expect(!!r.contracts).toBe(r.awards[0].status === "active");
    if (r.contracts) expect(r.contracts[0].awardID).toBe(r.awards[0].id);
  }
});

test("la descarga es estable y otro espacio sin compras no publica un paquete vacío", async () => {
  const repetido = await leerPaqueteOcds(ws, uri);
  expect(JSON.stringify(repetido)).toBe(texto);
  const compradores = new Set(datos.releases.map((r) => r.buyer.id));
  const idsProveedores = new Set(
    datos.releases.map((r) => r.awards[0].suppliers[0].id),
  );
  expect(compradores.size).toBe(1);
  expect(idsProveedores.size).toBe(proveedores.length);
  for (const id of [...compradores, ...idsProveedores]) {
    expect(id).toMatch(/^CO-HASH-[a-f0-9]{16}$/);
  }
  expect(
    await leerPaqueteOcds(await base.crearWorkspace(), uri),
  ).toBeUndefined();
});

test.each([
  ["880011005", "880011005-6"],
  ["880.011.005 6", "880011005-6"],
  ["880.011.005-6", "8800110056"],
  ["8800110059", "880011005-6"],
  ["88001106", "8800110-6"],
])("nombra al proveedor si el actor privado tiene NIT %s y el proveedor %s", async (actor, proveedor) => {
  const espacio = await base.crearWorkspace();
  // Datos históricos tal como se guardaron. La inscripción actual rechazaría
  // tanto el dígito de la reproducción como un NIT sin guion.
  await conTransaccion(async (tx) => {
    await tx.query(
      `with comprador as (
         insert into actores (workspace_id, nombre, tipo, nit)
         values ($1, 'Actor privado', 'privado', $2) returning id
       ), vendedor as (
         insert into proveedores (workspace_id, nit, razon_social, fecha_constitucion,
           actividad_ciiu, estado, monto_maximo_cop, verificacion)
         values ($1, $3, 'Nombre reservado', '2010-01-01', '3600',
           'precalificado', 100, '{"tipoPersona":"juridica"}') returning id
       ), rubro as (
         insert into rubros (workspace_id, codigo, nombre, frente, urgencia, tope_bps)
         values ($1, 'INTERNO', 'Agua', 'Atención', 1, 10000) returning id
       )
       insert into asignaciones (workspace_id, rubro_id, actor_id, proveedor_id,
         concepto, municipio, monto_cop, estado, solicitada_por)
       select $1, rubro.id, comprador.id, vendedor.id, 'Agua', 'Lunalta', 100,
         'apartada', 'prueba' from comprador, vendedor, rubro`,
      [espacio, actor, proveedor],
    );
    return { confirmar: true, valor: undefined };
  });
  const paquete = await leerPaqueteOcds(espacio, uri);
  if (!paquete) throw new Error("Falta el paquete");
  const [compra] = paquete.releases;
  expect(compra.parties[1]).toEqual({
    id: compra.awards[0].suppliers[0].id,
    name: "Nombre reservado",
    roles: ["supplier"],
  });
  expect(JSON.stringify(paquete)).toContain("Nombre reservado");
});

test.each([
  "secop-987654",
  "CC 1098765432",
  "CE-776655",
  "NIT 900123456-8",
])("reemplaza razón social con forma de identificador (%s) por etiqueta neutra en OCDS", async (nombreRechazado) => {
  const espacio = await base.crearWorkspace();
  await conTransaccion(async (tx) => {
    await tx.query(
      `with comprador as (
           insert into actores (workspace_id, nombre, tipo, nit)
           values ($1, 'Alcaldía de Prueba', 'publico', '800100524-1') returning id
         ), vendedor as (
           insert into proveedores (workspace_id, nit, razon_social, fecha_constitucion,
             actividad_ciiu, estado, monto_maximo_cop, verificacion)
           values ($1, '990088001-1', $2, '2020-01-01', '3600',
             'precalificado', 100, '{"tipoPersona":"natural"}') returning id
         ), rubro as (
           insert into rubros (workspace_id, codigo, nombre, frente, urgencia, tope_bps)
           values ($1, 'INTERNO', 'Agua', 'Atención', 1, 10000) returning id
         )
         insert into asignaciones (workspace_id, rubro_id, actor_id, proveedor_id,
           concepto, municipio, monto_cop, estado, solicitada_por)
         select $1, rubro.id, comprador.id, vendedor.id, 'Agua', 'Lunalta', 100,
           'apartada', 'prueba' from comprador, vendedor, rubro`,
      [espacio, nombreRechazado],
    );
    return { confirmar: true, valor: undefined };
  });
  const paquete = await leerPaqueteOcds(espacio, uri);
  if (!paquete) throw new Error("Falta el paquete");
  const [compra] = paquete.releases;
  expect(compra.parties[1].name).toBe("Persona natural");
  expect(JSON.stringify(paquete)).not.toContain(nombreRechazado);
  const directa = await conLectura(async (tx) => {
    const { rows } = await tx.query<{ id: string }>(
      "select id from proveedores where workspace_id = $1",
      [espacio],
    );
    const resolver = await leerPartes(tx, espacio);
    return resolver("proveedor", rows[0].id);
  });
  expect(directa).toEqual({});
});
