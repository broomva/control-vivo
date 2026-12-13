/**
 * Flujo de los fondos, con el estado construido solo con acciones
 * (`ejecutar`) sobre PostgreSQL real en un esquema desechable: un espacio
 * vacío, uno con dinero retenido en revisión y uno con el ciclo completo
 * hasta el pago.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { digitoVerificacionNit, type Rol } from "@control-vivo/ontology";
import { conTransaccion, ejecutar } from "../index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../pruebas";
import {
  CAPAS_FLUJO,
  etapasDeAsignacion,
  type FlujoFondo,
  flujoDelFondo,
} from "./flujo";

let base: BaseDePrueba;
const espera = 60_000;
beforeAll(async () => {
  base = await prepararBaseDePrueba();
}, espera);
afterAll(async () => {
  await base.cerrar();
}, espera);

const nit = (numero: string) => `${numero}-${digitoVerificacionNit(numero)}`;

async function accion(
  workspaceId: string,
  actionId: string,
  payload: unknown,
  rol: Rol,
  usuarioId: string = rol,
) {
  const r = await ejecutar({
    workspaceId,
    actionId,
    payload,
    usuario: { rol, id: usuarioId },
    mode: "commit",
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
  });
  if (r.decision === "bloqueado") {
    throw new Error(
      `${actionId} bloqueado: ${JSON.stringify(r.error ?? r.alertas)}`,
    );
  }
  return r;
}

/** Dos aportantes (uno es persona natural) y dos rubros con topes. */
async function espacioConPresupuesto(nombre: string) {
  const ws = await base.crearWorkspace(nombre);
  const gobernacion = await accion(
    ws,
    "actor.registrar",
    {
      nombre: "Gobernación de la Colina",
      tipo: "publico",
      nit: nit("800100200"),
    },
    "coordinador",
  );
  const donante = await accion(
    ws,
    "actor.registrar",
    { nombre: "Ana Ruiz Donante", tipo: "privado", nit: nit("1020304050") },
    "coordinador",
  );
  await accion(
    ws,
    "presupuesto.comprometer",
    {
      actorId: gobernacion.datos.actorId,
      montoCop: "70000000",
      soporte: "Decreto de la Colina",
    },
    "coordinador",
  );
  await accion(
    ws,
    "presupuesto.comprometer",
    {
      actorId: donante.datos.actorId,
      montoCop: "30000000",
      soporte: "Carta de donación",
    },
    "coordinador",
  );
  const agua = await accion(
    ws,
    "rubro.crear",
    {
      codigo: "AGUA",
      nombre: "Agua y saneamiento",
      frente: "Atención",
      urgencia: 1,
      pisoBps: 0,
    },
    "coordinador",
  );
  const alojamiento = await accion(
    ws,
    "rubro.crear",
    {
      codigo: "ALOJAMIENTO",
      nombre: "Alojamiento temporal",
      frente: "Atención",
      urgencia: 2,
      pisoBps: 0,
    },
    "coordinador",
  );
  await accion(
    ws,
    "topes.definir",
    {
      reparto: [
        { rubroId: agua.datos.rubroId, bps: 6000 },
        { rubroId: alojamiento.datos.rubroId, bps: 4000 },
      ],
      motivo: "Reparto inicial",
    },
    "coordinador",
  );
  return {
    ws,
    actorId: gobernacion.datos.actorId as string,
    agua: agua.datos.rubroId as string,
    alojamiento: alojamiento.datos.rubroId as string,
  };
}

async function inscribir(
  ws: string,
  razonSocial: string,
  numero: string,
  actividadCiiu: string,
  fechaConstitucion = "2015-05-02",
  /** Lo que la parte declara; null: no declara nada. */
  tipoPersona: "natural" | "juridica" | null = "juridica",
) {
  const r = await accion(
    ws,
    "proveedor.inscribir",
    {
      nit: nit(numero),
      ...(tipoPersona ? { tipoPersona } : {}),
      razonSocial,
      actividadCiiu,
      fechaConstitucion,
      representanteLegal: "Representante de prueba",
      beneficiariosFinales: ["Beneficiario de prueba"],
      contratosPrevios: 3,
    },
    "ordenador",
  );
  return { proveedorId: r.datos.proveedorId as string, nit: nit(numero) };
}

function asignar(
  ws: string,
  actorId: string,
  rubroId: string,
  proveedorId: string,
  montoCop: string,
) {
  return accion(
    ws,
    "asignacion.crear",
    {
      rubroId,
      actorId,
      proveedorId,
      concepto: "Suministros de emergencia",
      municipio: "La Colina",
      montoCop,
      cantidad: "30",
      unidad: "Unidad",
    },
    "ordenador",
  );
}

async function leer(ws: string): Promise<FlujoFondo> {
  const flujo = await flujoDelFondo(ws);
  if (!flujo) throw new Error("espacio inexistente");
  return flujo;
}

const valores = (flujo: FlujoFondo, capa: string) =>
  Object.fromEntries(
    flujo.nodos.filter((n) => n.capa === capa).map((n) => [n.id, n.valorCop]),
  );

/** Cada capa suma el total, y cada nodo intermedio entrega lo que recibe. */
function cuadra(flujo: FlujoFondo, total: string) {
  for (const capa of CAPAS_FLUJO) {
    const suma = flujo.nodos
      .filter((n) => n.capa === capa)
      .reduce((s, n) => s + BigInt(n.valorCop), 0n);
    expect([capa, suma.toString()]).toEqual([capa, total]);
  }
  const capaDe = new Map(flujo.nodos.map((n) => [n.id, n.capa]));
  for (const nodo of flujo.nodos) {
    const entra = flujo.enlaces
      .filter((e) => e.destino === nodo.id)
      .reduce((s, e) => s + BigInt(e.valorCop), 0n);
    const sale = flujo.enlaces
      .filter((e) => e.origen === nodo.id)
      .reduce((s, e) => s + BigInt(e.valorCop), 0n);
    if (nodo.capa !== "aportante") {
      expect([nodo.id, entra.toString()]).toEqual([nodo.id, nodo.valorCop]);
    }
    if (nodo.capa !== "etapa") {
      expect([nodo.id, sale.toString()]).toEqual([nodo.id, nodo.valorCop]);
    }
  }
  for (const enlace of flujo.enlaces) {
    const origen = CAPAS_FLUJO.indexOf(capaDe.get(enlace.origen) as never);
    const destino = CAPAS_FLUJO.indexOf(capaDe.get(enlace.destino) as never);
    expect([enlace, destino - origen]).toEqual([enlace, 1]);
    expect(enlace.valorCop).toMatch(/^[1-9]\d*$/);
  }
  for (const nodo of flujo.nodos) {
    expect(nodo.valorCop).toMatch(/^\d+$/);
    expect(nodo.id.startsWith(`${nodo.capa}:`)).toBe(true);
  }
}

describe("flujoDelFondo", () => {
  test(
    "un espacio inexistente devuelve undefined",
    async () => {
      expect(
        await flujoDelFondo("00000000-0000-4000-8000-000000000000"),
      ).toBeUndefined();
    },
    espera,
  );

  test(
    "espacio vacío: solo el fondo, en cero, sin enlaces ni eventos",
    async () => {
      const ws = await base.crearWorkspace("Fondo Vacío");
      const flujo = await leer(ws);
      expect(flujo.capas).toEqual([
        "aportante",
        "fondo",
        "rubro",
        "proveedor",
        "etapa",
      ]);
      expect(flujo.nodos).toEqual([
        {
          id: "fondo:fondo-vacio",
          capa: "fondo",
          etiqueta: "Fondo Vacío",
          valorCop: "0",
        },
      ]);
      expect(flujo.enlaces).toEqual([]);
      expect(flujo.ultimoEvento).toBeNull();
      expect(Number.isNaN(Date.parse(flujo.actualizadoEn))).toBe(false);
    },
    espera,
  );

  test(
    "solo comprometido: todo el dinero pasa por los nodos disponible",
    async () => {
      const { ws } = await espacioConPresupuesto("Fondo Comprometido");
      const flujo = await leer(ws);
      cuadra(flujo, "100000000");
      expect(valores(flujo, "aportante")).toEqual({
        "aportante:gobernacion-de-la-colina": "70000000",
        "aportante:personas-naturales": "30000000",
      });
      expect(valores(flujo, "etapa")).toEqual({
        "etapa:disponible": "100000000",
      });
      expect(
        flujo.enlaces.find(
          (e) => e.origen === "aportante:gobernacion-de-la-colina",
        ),
      ).toEqual({
        origen: "aportante:gobernacion-de-la-colina",
        destino: "fondo:fondo-comprometido",
        valorCop: "70000000",
        contratos: 1,
      });
    },
    espera,
  );

  test(
    "dinero retenido en revisión: proveedor nuevo, la asignación queda en revisión",
    async () => {
      const { ws, actorId, alojamiento } =
        await espacioConPresupuesto("Fondo en Revisión");
      const nuevo = await inscribir(
        ws,
        "Albergues Recientes S.A.S.",
        "901555666",
        "4111",
        new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10),
      );
      const creada = await asignar(
        ws,
        actorId,
        alojamiento,
        nuevo.proveedorId,
        "25000000",
      );
      expect(creada.decision).toBe("revision");
      expect(creada.alertas.map((a) => a.codigo)).toContain(
        "PROVEEDOR_EN_REVISION",
      );
      const flujo = await leer(ws);
      cuadra(flujo, "100000000");
      expect(valores(flujo, "rubro")).toEqual({
        "rubro:alojamiento": "25000000",
        "rubro:_disponible": "75000000",
      });
      expect(valores(flujo, "proveedor")).toEqual({
        "proveedor:albergues-recientes-s-a-s": "25000000",
        "proveedor:_disponible": "75000000",
      });
      expect(valores(flujo, "etapa")).toEqual({
        "etapa:disponible": "75000000",
        "etapa:en-revision": "25000000",
      });
      expect(flujo.ultimoEvento).toMatch(/^\d+$/);
    },
    espera,
  );

  test(
    "ciclo completo: factura, recibido parcial, pago parcial y pago final",
    async () => {
      const { ws, actorId, agua, alojamiento } = await espacioConPresupuesto(
        "Fondo Ciclo Completo",
      );
      const aguas = await inscribir(
        ws,
        "Aguas del Lucero S.A.S.",
        "900123456",
        "3600",
      );
      const persona = await inscribir(
        ws,
        "Pedro Pérez Gómez",
        "79111222",
        "4111",
        "2015-05-02",
        null,
      );
      const compra = await asignar(
        ws,
        actorId,
        agua,
        aguas.proveedorId,
        "30000000",
      );
      const asignacionId = compra.datos.asignacionId as string;
      await accion(ws, "asignacion.aprobar", { asignacionId }, "aprobador");
      const otra = await asignar(
        ws,
        actorId,
        alojamiento,
        persona.proveedorId,
        "20000000",
      );
      await accion(
        ws,
        "asignacion.aprobar",
        { asignacionId: otra.datos.asignacionId },
        "aprobador",
      );

      const antes = await leer(ws);
      cuadra(antes, "100000000");
      expect(valores(antes, "etapa")).toEqual({
        "etapa:disponible": "50000000",
        "etapa:asignado": "50000000",
      });

      const factura = await accion(
        ws,
        "factura.registrar",
        {
          asignacionId,
          nitEmisor: aguas.nit,
          numero: "FV-1",
          cufe: "a".repeat(96),
          montoCop: "30000000",
          fecha: "2026-03-01",
        },
        "ordenador",
      );
      expect(factura.datos.estado).toBe("registrada");
      const recibido = {
        asignacionId,
        cantidadEsperada: "30",
        receptor: "Mar del Río",
        canal: "web",
        evidencia: { acta: "Recibí los suministros" },
      };
      await accion(
        ws,
        "recibido.registrar",
        { ...recibido, cantidadRecibida: "20" },
        "receptor",
      );
      const conRecibido = await leer(ws);
      cuadra(conRecibido, "100000000");
      expect(valores(conRecibido, "etapa")).toEqual({
        "etapa:disponible": "50000000",
        "etapa:asignado": "20000000",
        "etapa:facturado": "10000000",
        "etapa:recibido": "20000000",
      });

      await accion(
        ws,
        "pago.girar",
        { facturaId: factura.datos.facturaId },
        "aprobador",
      );
      const pagoParcial = await leer(ws);
      cuadra(pagoParcial, "100000000");
      expect(valores(pagoParcial, "etapa")).toEqual({
        "etapa:disponible": "50000000",
        "etapa:asignado": "20000000",
        "etapa:facturado": "10000000",
        "etapa:pagado": "20000000",
      });
      expect(BigInt(pagoParcial.ultimoEvento ?? "0")).toBeGreaterThan(
        BigInt(conRecibido.ultimoEvento ?? "0"),
      );

      await accion(
        ws,
        "recibido.registrar",
        { ...recibido, cantidadRecibida: "10" },
        "receptor",
      );
      await accion(
        ws,
        "pago.girar",
        { facturaId: factura.datos.facturaId },
        "aprobador",
      );
      const final = await leer(ws);
      cuadra(final, "100000000");
      expect(valores(final, "etapa")).toEqual({
        "etapa:disponible": "50000000",
        "etapa:asignado": "20000000",
        "etapa:pagado": "30000000",
      });
      expect(valores(final, "proveedor")).toEqual({
        "proveedor:aguas-del-lucero-s-a-s": "30000000",
        "proveedor:personas-naturales": "20000000",
        "proveedor:_disponible": "50000000",
      });
      expect(final.enlaces).toContainEqual({
        origen: "fondo:fondo-ciclo-completo",
        destino: "rubro:agua",
        valorCop: "30000000",
        contratos: 1,
      });
      expect(final.enlaces).toContainEqual({
        origen: "proveedor:aguas-del-lucero-s-a-s",
        destino: "etapa:pagado",
        valorCop: "30000000",
        contratos: 1,
      });

      // Ni nombre ni documento de una persona natural, en ninguna capa.
      const texto = JSON.stringify(final);
      for (const privado of [
        "Pedro",
        "Pérez",
        "79111222",
        "Ana Ruiz",
        "1020304050",
      ]) {
        expect([privado, texto.includes(privado)]).toEqual([privado, false]);
      }
    },
    espera,
  );
});

describe("flujoDelFondo: identificadores y dinero retenido", () => {
  test(
    "un rubro con código DISPONIBLE no se funde con el dinero sin asignar",
    async () => {
      const { ws, actorId, agua, alojamiento } =
        await espacioConPresupuesto("Fondo Choque");
      const disponible = await accion(
        ws,
        "rubro.crear",
        {
          codigo: "DISPONIBLE",
          nombre: "Rubro que se llama Disponible",
          frente: "Atención",
          urgencia: 3,
          pisoBps: 0,
        },
        "coordinador",
      );
      const rubroId = disponible.datos.rubroId as string;
      await accion(
        ws,
        "topes.definir",
        {
          reparto: [
            { rubroId: agua, bps: 3000 },
            { rubroId: alojamiento, bps: 3000 },
            { rubroId, bps: 4000 },
          ],
          motivo: "Reparto con el rubro nuevo",
        },
        "coordinador",
      );
      const aguas = await inscribir(
        ws,
        "Aguas del Choque S.A.S.",
        "900123457",
        "3600",
      );
      await asignar(ws, actorId, rubroId, aguas.proveedorId, "40000000");
      const flujo = await leer(ws);
      cuadra(flujo, "100000000");
      expect(valores(flujo, "rubro")).toEqual({
        "rubro:disponible": "40000000",
        "rubro:_disponible": "60000000",
      });
      expect(
        flujo.nodos.find((n) => n.id === "rubro:disponible")?.etiqueta,
      ).toBe("Rubro que se llama Disponible");
    },
    espera,
  );

  test(
    "dos proveedores con el mismo nombre: un contador, nunca su NIT",
    async () => {
      const { ws, actorId, agua, alojamiento } =
        await espacioConPresupuesto("Fondo Homónimos");
      const primero = await inscribir(
        ws,
        "Suministros Gemelos S.A.S.",
        "900222333",
        "3600",
      );
      const segundo = await inscribir(
        ws,
        "Suministros Gemelos S.A.S.",
        "900444555",
        "5510",
      );
      const natural = await inscribir(
        ws,
        "Personas Naturales S.A.S.",
        "900666777",
        "5510",
      );
      const grupo = await inscribir(
        ws,
        "Personas Naturales",
        "900888999",
        "5510",
      );
      const tercero = await inscribir(
        ws,
        "Suministros Gemelos S.A.S.",
        "900111444",
        "5510",
      );
      const delPrimero = await asignar(
        ws,
        actorId,
        agua,
        primero.proveedorId,
        "10000000",
      );
      await asignar(ws, actorId, alojamiento, segundo.proveedorId, "8000000");
      await asignar(ws, actorId, alojamiento, natural.proveedorId, "6000000");
      await asignar(ws, actorId, alojamiento, grupo.proveedorId, "4000000");
      await asignar(ws, actorId, alojamiento, tercero.proveedorId, "3000000");
      const flujo = await leer(ws);
      cuadra(flujo, "100000000");
      expect(valores(flujo, "proveedor")).toEqual({
        "proveedor:suministros-gemelos-s-a-s": "10000000",
        "proveedor:suministros-gemelos-s-a-s-2": "8000000",
        "proveedor:personas-naturales-s-a-s": "6000000",
        "proveedor:personas-naturales-2": "4000000",
        "proveedor:suministros-gemelos-s-a-s-3": "3000000",
        "proveedor:_disponible": "69000000",
      });
      const ids = flujo.nodos.map((n) => n.id).join(" ");
      for (const numero of [
        "900222333",
        "900444555",
        "900666777",
        "900888999",
        "900111444",
        "800100200",
      ]) {
        expect([numero, ids.includes(numero)]).toEqual([numero, false]);
      }

      // Anular la asignación del primero no le pasa su id al segundo.
      await accion(
        ws,
        "asignacion.anular",
        { asignacionId: delPrimero.datos.asignacionId, motivo: "Cancelada" },
        "coordinador",
      );
      const despues = await leer(ws);
      cuadra(despues, "100000000");
      expect(valores(despues, "proveedor")).toMatchObject({
        "proveedor:suministros-gemelos-s-a-s-2": "8000000",
        "proveedor:suministros-gemelos-s-a-s-3": "3000000",
      });
      expect(
        valores(despues, "proveedor")["proveedor:suministros-gemelos-s-a-s"],
      ).toBeUndefined();
    },
    espera,
  );

  test(
    "persona natural con documento en forma de NIT: sin nombre, en el nodo agrupado",
    async () => {
      const { ws, actorId, agua, alojamiento } =
        await espacioConPresupuesto("Fondo Privacidad");
      // Declarada natural, aunque su documento parece un NIT de empresa.
      const declarada = await inscribir(
        ws,
        "Nombre Persona Sintetica",
        "900700817",
        "3600",
        "2015-05-02",
        "natural",
      );
      const cedula = await inscribir(
        ws,
        "Otra Persona Sintetica",
        "79333444",
        "5510",
        "2015-05-02",
        null,
      );
      await asignar(ws, actorId, agua, declarada.proveedorId, "9000000");
      await asignar(ws, actorId, alojamiento, cedula.proveedorId, "5000000");
      const flujo = await leer(ws);
      cuadra(flujo, "100000000");
      expect(valores(flujo, "proveedor")).toEqual({
        "proveedor:personas-naturales": "14000000",
        "proveedor:_disponible": "86000000",
      });
      const texto = JSON.stringify(flujo);
      for (const privado of [
        "Nombre Persona Sintetica",
        "nombre-persona-sintetica",
        "Otra Persona Sintetica",
        "900700817",
        "79333444",
      ]) {
        expect([privado, texto.includes(privado)]).toEqual([privado, false]);
      }
    },
    espera,
  );

  test(
    "dos actores registrados con el mismo NIT escrito distinto son dos nodos",
    async () => {
      const ws = await base.crearWorkspace("Fondo Mismo NIT");
      const numero = "900555111";
      const uno = await accion(
        ws,
        "actor.registrar",
        {
          nombre: "Actor Uno",
          tipo: "publico",
          nit: `${numero.slice(0, 3)}.${numero.slice(3, 6)}.${numero.slice(6)}-${digitoVerificacionNit(numero)}`,
        },
        "coordinador",
      );
      const dos = await accion(
        ws,
        "actor.registrar",
        { nombre: "Actor Dos", tipo: "publico", nit: nit(numero) },
        "coordinador",
      );
      expect(uno.datos.actorId).not.toBe(dos.datos.actorId);
      for (const [actor, montoCop] of [
        [uno, "3000000"],
        [dos, "6000000"],
      ] as const) {
        await accion(
          ws,
          "presupuesto.comprometer",
          { actorId: actor.datos.actorId, montoCop, soporte: "Aporte" },
          "coordinador",
        );
      }
      const flujo = await leer(ws);
      cuadra(flujo, "9000000");
      expect(
        flujo.nodos
          .filter((n) => n.capa === "aportante")
          .map(({ id, etiqueta, valorCop }) => ({ id, etiqueta, valorCop })),
      ).toEqual([
        {
          id: "aportante:actor-dos",
          etiqueta: "Actor Dos",
          valorCop: "6000000",
        },
        {
          id: "aportante:actor-uno",
          etiqueta: "Actor Uno",
          valorCop: "3000000",
        },
      ]);
    },
    espera,
  );

  test(
    "factura en revisión: su monto queda en la etapa en revisión, no en facturado",
    async () => {
      const { ws, actorId, alojamiento } = await espacioConPresupuesto(
        "Fondo Factura Retenida",
      );
      // Actividad 3110 (muebles) no corresponde al rubro de alojamiento.
      const muebles = await inscribir(
        ws,
        "Muebles de la Colina S.A.S.",
        "900123458",
        "3110",
      );
      const compra = await asignar(
        ws,
        actorId,
        alojamiento,
        muebles.proveedorId,
        "25000000",
      );
      const asignacionId = compra.datos.asignacionId as string;
      await accion(ws, "asignacion.aprobar", { asignacionId }, "aprobador");
      const factura = await accion(
        ws,
        "factura.registrar",
        {
          asignacionId,
          nitEmisor: muebles.nit,
          numero: "FM-1",
          cufe: "b".repeat(96),
          montoCop: "10000000",
          fecha: "2026-03-01",
        },
        "ordenador",
      );
      expect(factura.datos.estado).toBe("en_revision");
      const retenida = await leer(ws);
      cuadra(retenida, "100000000");
      expect(valores(retenida, "etapa")).toEqual({
        "etapa:disponible": "75000000",
        "etapa:asignado": "15000000",
        "etapa:en-revision": "10000000",
      });

      await accion(
        ws,
        "factura.resolver",
        {
          facturaId: factura.datos.facturaId,
          decision: "liberar",
          motivo: "Soporte revisado",
        },
        "aprobador",
      );
      const liberada = await leer(ws);
      cuadra(liberada, "100000000");
      expect(valores(liberada, "etapa")).toEqual({
        "etapa:disponible": "75000000",
        "etapa:asignado": "15000000",
        "etapa:facturado": "10000000",
      });
    },
    espera,
  );

  test(
    "proveedor rechazado: su asignación entera queda bloqueada",
    async () => {
      const { ws, actorId, agua } = await espacioConPresupuesto(
        "Fondo Proveedor Rechazado",
      );
      const reciente = await inscribir(
        ws,
        "Aguas Recientes S.A.S.",
        "900123459",
        "3600",
        new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10),
      );
      const creada = await asignar(
        ws,
        actorId,
        agua,
        reciente.proveedorId,
        "20000000",
      );
      expect(creada.decision).toBe("revision");
      expect(valores(await leer(ws), "etapa")).toEqual({
        "etapa:disponible": "80000000",
        "etapa:en-revision": "20000000",
      });

      await accion(
        ws,
        "proveedor.resolver",
        {
          proveedorId: reciente.proveedorId,
          decision: "rechazar",
          motivo: "Sin trayectoria verificable",
        },
        "aprobador",
      );
      const rechazado = await leer(ws);
      cuadra(rechazado, "100000000");
      expect(valores(rechazado, "etapa")).toEqual({
        "etapa:disponible": "80000000",
        "etapa:bloqueado": "20000000",
      });
    },
    espera,
  );
});

describe("flujoDelFondo: solo se nombra una persona jurídica declarada", () => {
  test(
    "aportante privado con documento de empresa y el mismo como proveedor natural: ambos anónimos",
    async () => {
      const ws = await base.crearWorkspace("Fondo Bruma");
      const documento = nit("900700901");
      const aportante = await accion(
        ws,
        "actor.registrar",
        { nombre: "Ficción Persona Bruma", tipo: "privado", nit: documento },
        "coordinador",
      );
      const fondo = await accion(
        ws,
        "actor.registrar",
        {
          nombre: "Fondo Público Bruma",
          tipo: "publico",
          nit: nit("800700902"),
        },
        "coordinador",
      );
      for (const [actorId, montoCop] of [
        [aportante.datos.actorId, "4000000"],
        [fondo.datos.actorId, "6000000"],
      ]) {
        await accion(
          ws,
          "presupuesto.comprometer",
          { actorId, montoCop, soporte: "Aporte" },
          "coordinador",
        );
      }
      const rubro = await accion(
        ws,
        "rubro.crear",
        {
          codigo: "AGUA",
          nombre: "Agua",
          frente: "Atención",
          urgencia: 1,
          pisoBps: 0,
        },
        "coordinador",
      );
      await accion(
        ws,
        "topes.definir",
        {
          reparto: [{ rubroId: rubro.datos.rubroId, bps: 10000 }],
          motivo: "Todo al agua",
        },
        "coordinador",
      );
      const vendedor = await inscribir(
        ws,
        "Ficción Persona Bruma",
        "900700901",
        "3600",
        "2015-05-02",
        "natural",
      );
      await asignar(
        ws,
        fondo.datos.actorId as string,
        rubro.datos.rubroId as string,
        vendedor.proveedorId,
        "2000000",
      );
      const flujo = await leer(ws);
      cuadra(flujo, "10000000");
      expect(valores(flujo, "aportante")).toEqual({
        "aportante:fondo-publico-bruma": "6000000",
        "aportante:personas-naturales": "4000000",
      });
      expect(valores(flujo, "proveedor")).toMatchObject({
        "proveedor:personas-naturales": "2000000",
      });
      const texto = JSON.stringify(flujo);
      for (const privado of [
        "Ficción Persona Bruma",
        "persona-bruma",
        "900700901",
      ]) {
        expect([privado, texto.includes(privado)]).toEqual([privado, false]);
      }
    },
    espera,
  );

  test(
    'una declaración guardada que no es exactamente "juridica" no publica el nombre',
    async () => {
      const { ws, actorId, agua } = await espacioConPresupuesto(
        "Fondo Declaraciones",
      );
      const raros: [string, string | null][] = [
        ["número", "jsonb_set(verificacion, '{tipoPersona}', '17')"],
        ["objeto", "jsonb_set(verificacion, '{tipoPersona}', '{}')"],
        ["lista", "jsonb_set(verificacion, '{tipoPersona}', '[]')"],
        ["null JSON", "jsonb_set(verificacion, '{tipoPersona}', 'null')"],
        ["ausente", "verificacion - 'tipoPersona'"],
        [
          "mayúsculas",
          "jsonb_set(verificacion, '{tipoPersona}', '\"JURIDICA\"')",
        ],
        ["texto", "'\"juridica\"'::jsonb"],
        ["vacía", "'{}'::jsonb"],
      ];
      let numero = 900700910;
      for (const [nombre, expresion] of raros) {
        numero += 1;
        const p = await inscribir(
          ws,
          `Declaración ${nombre} Sintética`,
          String(numero),
          "3600",
        );
        await conTransaccion(async (tx) => {
          await tx.query(
            `update proveedores set verificacion = ${expresion} where id = $1`,
            [p.proveedorId],
          );
          return { confirmar: true, valor: undefined };
        });
        await asignar(ws, actorId, agua, p.proveedorId, "1000000");
      }
      const flujo = await leer(ws);
      cuadra(flujo, "100000000");
      expect(valores(flujo, "proveedor")).toEqual({
        "proveedor:personas-naturales": "8000000",
        "proveedor:_disponible": "92000000",
      });
      expect(JSON.stringify(flujo)).not.toContain("Sintética");
    },
    espera,
  );

  test(
    "si el primer homónimo deja de ser publicable, el segundo conserva su -2",
    async () => {
      const { ws, actorId, agua, alojamiento } =
        await espacioConPresupuesto("Fondo Visibilidad");
      const primero = await inscribir(
        ws,
        "Suministros Visibles S.A.S.",
        "900700921",
        "3600",
      );
      const segundo = await inscribir(
        ws,
        "Suministros Visibles S.A.S.",
        "900700922",
        "5510",
      );
      await asignar(ws, actorId, agua, primero.proveedorId, "5000000");
      await asignar(ws, actorId, alojamiento, segundo.proveedorId, "3000000");
      expect(valores(await leer(ws), "proveedor")).toMatchObject({
        "proveedor:suministros-visibles-s-a-s": "5000000",
        "proveedor:suministros-visibles-s-a-s-2": "3000000",
      });
      await conTransaccion(async (tx) => {
        await tx.query(
          "update proveedores set verificacion = verificacion - 'tipoPersona' where id = $1",
          [primero.proveedorId],
        );
        return { confirmar: true, valor: undefined };
      });
      const despues = await leer(ws);
      cuadra(despues, "100000000");
      expect(valores(despues, "proveedor")).toEqual({
        "proveedor:suministros-visibles-s-a-s-2": "3000000",
        "proveedor:personas-naturales": "5000000",
        "proveedor:_disponible": "92000000",
      });
    },
    espera,
  );
});

describe("reglas puras", () => {
  test("etapas en una rejilla de montos: suman el monto, sin negativos, cadena respetada", () => {
    const montos = [1n, 7n, 1000n, 14000000n];
    let casos = 0;
    for (const monto of montos) {
      const partes = [0n, monto / 3n, monto / 2n, monto];
      for (const validado of partes)
        for (const enRevision of partes) {
          if (validado + enRevision > monto) continue;
          for (const pagado of [0n, validado / 2n, validado])
            for (const recibida of [null, 0n, 500n, 1000n, 2000n])
              for (const bloqueado of [false, true]) {
                casos += 1;
                const etapas = etapasDeAsignacion({
                  montoCop: monto,
                  pagadoCop: pagado,
                  esperada: recibida === null ? null : 1000n,
                  recibida,
                  facturadoCop: validado,
                  facturaEnRevisionCop: enRevision,
                  apartadaEnRevision: false,
                  proveedorBloqueado: bloqueado,
                });
                const v = (e: string) => etapas.get(e as never) ?? 0n;
                const caso = { monto, validado, enRevision, pagado, recibida };
                let suma = 0n;
                for (const valor of etapas.values()) {
                  expect([caso, valor >= 0n]).toEqual([caso, true]);
                  suma += valor;
                }
                expect([caso, suma]).toEqual([caso, monto]);
                // pagado ⊆ recibido ⊆ facturado validado.
                expect([caso, v("pagado")]).toEqual([caso, pagado]);
                expect([
                  caso,
                  v("pagado") + v("recibido") + v("facturado"),
                ]).toEqual([caso, validado > pagado ? validado : pagado]);
                // Lo retenido en revisión es exactamente lo de las facturas
                // en revisión (el tablero), también con el proveedor bloqueado.
                expect([caso, v("en-revision")]).toEqual([caso, enRevision]);
              }
        }
    }
    expect(casos).toBeGreaterThan(500);
  });

  test("las etapas de una asignación suman su monto", () => {
    const etapas = etapasDeAsignacion({
      montoCop: 1_000n,
      pagadoCop: 200n,
      esperada: 3_000n,
      recibida: 1_000n,
      facturadoCop: 700n,
      facturaEnRevisionCop: 500n,
      apartadaEnRevision: false,
      proveedorBloqueado: false,
    });
    expect(Object.fromEntries(etapas)).toEqual({
      pagado: 200n,
      recibido: 133n,
      facturado: 367n,
      "en-revision": 300n,
      asignado: 0n,
    });
    const bloqueada = etapasDeAsignacion({
      montoCop: 1_000n,
      pagadoCop: 0n,
      esperada: null,
      recibida: null,
      facturadoCop: 0n,
      facturaEnRevisionCop: 0n,
      apartadaEnRevision: false,
      proveedorBloqueado: true,
    });
    expect(bloqueada.get("bloqueado")).toBe(1_000n);
  });
});
