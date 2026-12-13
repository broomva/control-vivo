/**
 * Vista Ciudadana con filtros, con el estado construido solo con acciones
 * (`ejecutar`) sobre PostgreSQL real en un esquema desechable. Fija que los
 * filtros recortan todo de forma consistente, que las cifras cuadran con el
 * tablero y con el flujo, y que se conservan los nombres.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  ACCIONES,
  digitoVerificacionNit,
  type Rol,
} from "@control-vivo/ontology";
import { usarPausaDeInstantaneaEnPruebas } from "../db";
import { conTransaccion, ejecutar } from "../index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../pruebas";
import { totalesFacturados } from "./facturado";
import { flujoDelFondo } from "./flujo";
import {
  camposExigidos,
  clavesDeRubros,
  ETAPAS_VISTA,
  huellaSha256,
  leerPaginaPublica,
  leerVistaPublica,
  rubroDeClave,
  sujetoDeAccion,
  type VistaPublica,
} from "./vista";

let base: BaseDePrueba;
const espera = 60_000;
const nit = (numero: string) => `${numero}-${digitoVerificacionNit(numero)}`;

async function ejecutarAccion(
  ws: string,
  actionId: string,
  payload: unknown,
  rol: Rol,
) {
  return ejecutar({
    workspaceId: ws,
    actionId,
    payload,
    usuario: { rol, id: rol },
    mode: "commit",
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
  });
}

async function accion(
  ws: string,
  actionId: string,
  payload: unknown,
  rol: Rol,
) {
  const r = await ejecutarAccion(ws, actionId, payload, rol);
  if (r.decision === "bloqueado" || r.error) {
    throw new Error(`${actionId}: ${JSON.stringify(r.error ?? r.alertas)}`);
  }
  return r.datos as Record<string, string>;
}

let ws: string;
/**
 * Códigos de rubro con forma de documento (el caso del revisor): un nombre
 * neutro y un número de cédula o de NIT en el código. Ninguno sale.
 */
const CODIGOS = {
  agua: "CC7766554433",
  // Código estatutario: la regla de actividad del proveedor lo lee.
  alojamiento: "ALOJAMIENTO",
  aguaBis: "TI 99887766",
};
const rubroIds = { agua: "", alojamiento: "", aguaBis: "" };
/** Clave pública de cada rubro, leída de vuelta por la vista. */
const claves = { agua: "", alojamiento: "", aguaBis: "" };
let gobernacion: string;
let donante: string;
const ids = { a1: "", a2: "", a3: "" };
let facturaRetenida = "";

async function leer(filtro = {}): Promise<VistaPublica> {
  const v = await leerVistaPublica(ws, filtro);
  if (!v) throw new Error("espacio inexistente");
  return v;
}

beforeAll(async () => {
  base = await prepararBaseDePrueba();
  ws = await base.crearWorkspace("Fondo de la Vista");
  gobernacion = (
    await accion(
      ws,
      "actor.registrar",
      {
        nombre: "Gobernación de la Colina",
        tipo: "publico",
        nit: nit("800100200"),
      },
      "coordinador",
    )
  ).actorId;
  donante = (
    await accion(
      ws,
      "actor.registrar",
      { nombre: "Ana Ruiz Donante", tipo: "privado", nit: nit("1020304050") },
      "coordinador",
    )
  ).actorId;
  for (const [actorId, montoCop] of [
    [gobernacion, "70000000"],
    [donante, "30000000"],
  ]) {
    await accion(
      ws,
      "presupuesto.comprometer",
      { actorId, montoCop, soporte: "Soporte de prueba" },
      "coordinador",
    );
  }
  const rubro = async (codigo: string, nombre: string, urgencia: number) =>
    (
      await accion(
        ws,
        "rubro.crear",
        { codigo, nombre, frente: "Atención", urgencia, pisoBps: 0 },
        "coordinador",
      )
    ).rubroId;
  const agua = await rubro(CODIGOS.agua, "Agua y saneamiento", 1);
  const alojamiento = await rubro(
    CODIGOS.alojamiento,
    "Alojamiento temporal",
    2,
  );
  await accion(
    ws,
    "topes.definir",
    {
      reparto: [
        { rubroId: agua, bps: 6000 },
        { rubroId: alojamiento, bps: 4000 },
      ],
      motivo: "Reparto inicial",
    },
    "coordinador",
  );
  // Un tercer rubro, sin cupo, cuyo nombre da el mismo slug que el primero.
  const aguaBis = await rubro(CODIGOS.aguaBis, "Agua y Saneamiento", 3);
  Object.assign(rubroIds, { agua, alojamiento, aguaBis });
  const inscribir = async (
    razonSocial: string,
    numero: string,
    tipoPersona: "juridica" | "natural",
  ) =>
    (
      await accion(
        ws,
        "proveedor.inscribir",
        {
          nit: nit(numero),
          tipoPersona,
          razonSocial,
          actividadCiiu: "3600",
          fechaConstitucion: "2015-05-02",
          representanteLegal: "Representante de prueba",
          beneficiariosFinales: ["Beneficiario de prueba"],
          contratosPrevios: 3,
        },
        "ordenador",
      )
    ).proveedorId;
  const aguas = await inscribir(
    "Aguas de la Colina S.A.S.",
    "901555111",
    "juridica",
  );
  const persona = await inscribir(
    "Pedro Pérez Proveedor",
    "1030405060",
    "natural",
  );
  const asignar = async (
    actorId: string,
    rubroId: string,
    proveedorId: string,
    montoCop: string,
  ) => {
    const { asignacionId } = await accion(
      ws,
      "asignacion.crear",
      {
        rubroId,
        actorId,
        proveedorId,
        concepto: "Objeto contractual secreto",
        municipio: "La Colina",
        montoCop,
        cantidad: "30",
        unidad: "Unidad",
      },
      "ordenador",
    );
    await accion(ws, "asignacion.aprobar", { asignacionId }, "aprobador");
    return asignacionId;
  };
  const factura = (asignacionId: string, numero: string, letra: string) =>
    ejecutarAccion(
      ws,
      "factura.registrar",
      {
        asignacionId,
        nitEmisor: nit("901555111"),
        numero,
        cufe: letra.repeat(96),
        montoCop: "30000000",
        fecha: "2026-03-01",
      },
      "ordenador",
    );
  // A1: facturada con soporte validado y recibida en parte.
  ids.a1 = await asignar(gobernacion, agua, aguas, "30000000");
  expect((await factura(ids.a1, "FV-1", "a")).decision).toBe("permitido");
  await accion(
    ws,
    "recibido.registrar",
    {
      asignacionId: ids.a1,
      cantidadEsperada: "30",
      cantidadRecibida: "20",
      receptor: "Receptora de prueba",
      canal: "web",
      evidencia: { acta: "Acta de prueba" },
    },
    "receptor",
  );
  // A2: a nombre de la donante privada, con un proveedor persona natural.
  ids.a2 = await asignar(donante, alojamiento, persona, "20000000");
  // A3: factura parecida a la de A1 (mismo emisor e importe): retenida.
  ids.a3 = await asignar(gobernacion, agua, aguas, "30000000");
  const retenida = await factura(ids.a3, "FV-2", "b");
  expect(retenida.decision).toBe("revision");
  facturaRetenida = (retenida.datos as { facturaId: string }).facturaId;
  // Dos pagos de la factura retenida, detenidos (FACTURA_NO_LIBERADA): uno
  // con un `asignacionId` ajeno en el pedido, otro con el id en mayúsculas.
  // Los dos tocan A3, la compra dueña de la factura.
  for (const payload of [
    { facturaId: facturaRetenida, asignacionId: ids.a2 },
    { facturaId: facturaRetenida.toUpperCase() },
  ]) {
    const pago = await ejecutarAccion(ws, "pago.girar", payload, "aprobador");
    expect([pago.decision, pago.alertas.map((a) => a.codigo)]).toEqual([
      "bloqueado",
      ["FACTURA_NO_LIBERADA"],
    ]);
  }
  // Un intento que el cupo detiene: no mueve dinero, deja un bloqueo.
  const bloqueado = await ejecutarAccion(
    ws,
    "asignacion.crear",
    {
      rubroId: alojamiento,
      actorId: gobernacion,
      proveedorId: aguas,
      concepto: "Objeto contractual secreto",
      municipio: "La Colina",
      montoCop: "50000000",
      cantidad: "1",
      unidad: "Unidad",
    },
    "ordenador",
  );
  expect(bloqueado.decision).toBe("bloqueado");
  // Ida y vuelta: cada clave publicada elige un rubro; se guarda cuál.
  for (const opcion of (await leer()).opciones.rubros) {
    const elegido = (await leer({ rubro: opcion.clave })).filtro.rubro;
    const nombre = Object.entries(rubroIds).find(
      ([, id]) => id === elegido?.rubroId,
    )?.[0] as keyof typeof claves;
    claves[nombre] = opcion.clave;
  }
}, espera);

afterAll(async () => {
  await base.cerrar();
}, espera);

const TODAS = [
  "CUPO_EXCEDIDO",
  "ENTREGA_PARCIAL",
  "FACTURA_NO_LIBERADA",
  "FACTURA_NO_LIBERADA",
  "FACTURA_PARECIDA",
  "PROVEEDOR_ACTIVIDAD_AJENA",
];
const codigos = (v: VistaPublica) => v.alertas.map((a) => a.codigo).sort();
const compras = (v: VistaPublica) => v.compras.map((c) => c.compraId).sort();
const suma = (valores: string[]) =>
  valores.reduce((s, v) => s + BigInt(v), 0n).toString();

describe("leerVistaPublica", () => {
  test("un espacio inexistente devuelve undefined", async () => {
    expect(
      await leerVistaPublica("00000000-0000-4000-8000-000000000000"),
    ).toBeUndefined();
  });

  test("sin filtro: todo el fondo, cuadrado con el tablero y con el flujo", async () => {
    const v = await leer();
    expect(v.fondo).toEqual({
      comprometidoCop: "100000000",
      asignadoCop: "80000000",
      disponibleCop: "20000000",
    });
    expect(v.seleccion).toEqual({
      compras: 3,
      asignadoCop: "80000000",
      etapas: {
        asignado: "20000000",
        facturado: "10000000",
        recibido: "20000000",
        pagado: "0",
        "en-revision": "30000000",
        bloqueado: "0",
      },
      enEstadoCop: null,
      alertas: { bloqueo: 3, revision: 2, aviso: 1 },
    });
    // Cada peso en una sola etapa.
    expect(suma(Object.values(v.seleccion.etapas))).toBe("80000000");
    expect(suma(v.porRubro.map((r) => r.asignadoCop))).toBe("80000000");
    // Facturado y retenido: los del tablero (predicados compartidos).
    const tablero = await conTransaccion(async (tx) => ({
      confirmar: false,
      valor: await totalesFacturados(tx, ws),
    }));
    const facturas = v.compras.flatMap((c) => c.facturas);
    expect([
      suma(
        facturas.filter((f) => f.estado === "validada").map((f) => f.montoCop),
      ),
      suma(
        facturas
          .filter((f) => f.estado === "en_revision")
          .map((f) => f.montoCop),
      ),
    ]).toEqual([
      tablero.facturadoCop.toString(),
      tablero.enRevisionCop.toString(),
    ]);
    // Las etapas son las del flujo del Atlas.
    const flujo = await flujoDelFondo(ws);
    for (const etapa of ETAPAS_VISTA) {
      const nodo = flujo?.nodos.find((n) => n.id === `etapa:${etapa}`);
      expect([etapa, nodo?.valorCop ?? "0"]).toEqual([
        etapa,
        v.seleccion.etapas[etapa],
      ]);
    }
    expect(codigos(v)).toEqual(TODAS);
  });

  test("salen los nombres sin documentos ni objeto del contrato", async () => {
    const v = await leer();
    expect(v.opciones.aportantes.map((a) => a.nombre)).toEqual([
      "Ana Ruiz Donante",
      "Gobernación de la Colina",
    ]);
    const a2 = v.compras.find((c) => c.compraId === ids.a2);
    expect(a2?.aportante).toEqual({
      nombre: "Ana Ruiz Donante",
      publico: true,
    });
    expect(a2?.proveedor).toEqual({
      nombre: "Pedro Pérez Proveedor",
      publico: true,
    });
    expect(v.compras.find((c) => c.compraId === ids.a1)?.proveedor).toEqual({
      nombre: "Aguas de la Colina S.A.S.",
      publico: true,
    });
    const texto = JSON.stringify(v);
    for (const prohibido of [
      "1020304050",
      "1030405060",
      "901555111",
      "800100200",
      "Objeto contractual",
      "FV-1",
      "aaaa",
      "Receptora",
      "Soporte de prueba",
    ]) {
      expect([prohibido, texto.includes(prohibido)]).toEqual([
        prohibido,
        false,
      ]);
    }
  });

  test("aportante: sus compras registradas, sus alertas y su compromiso", async () => {
    const v = await leer({ aportante: gobernacion });
    expect(v.filtro.aportante).toEqual({
      actorId: gobernacion,
      nombre: "Gobernación de la Colina",
      comprometidoCop: "70000000",
    });
    expect(compras(v)).toEqual([ids.a1, ids.a3].sort());
    expect(v.seleccion.asignadoCop).toBe("60000000");
    expect(codigos(v)).toEqual([
      "CUPO_EXCEDIDO",
      "ENTREGA_PARCIAL",
      "FACTURA_NO_LIBERADA",
      "FACTURA_NO_LIBERADA",
      "FACTURA_PARECIDA",
    ]);
  });

  test("el aportante privado es elegible y se ignoran los inexistentes", async () => {
    const todo = await leer();
    expect((await leer({ aportante: donante })).filtro.aportante?.nombre).toBe(
      "Ana Ruiz Donante",
    );
    for (const aportante of [crypto.randomUUID(), "no-es-un-id"]) {
      const v = await leer({ aportante });
      expect(v.filtro.ignorados).toEqual(["aportante"]);
      expect({ ...v, filtro: todo.filtro }).toEqual(todo);
    }
  });

  test("rubro y estado recortan compras, cifras y alertas", async () => {
    const alojamiento = await leer({ rubro: claves.alojamiento });
    expect(compras(alojamiento)).toEqual([ids.a2]);
    expect(alojamiento.porRubro.map((r) => r.clave)).toEqual([
      claves.alojamiento,
    ]);
    expect(codigos(alojamiento)).toEqual([
      "CUPO_EXCEDIDO",
      "PROVEEDOR_ACTIVIDAD_AJENA",
    ]);

    const revision = await leer({ estado: "en-revision" });
    expect(compras(revision)).toEqual([ids.a3]);
    expect(revision.seleccion.enEstadoCop).toBe("30000000");
    expect(codigos(revision)).toEqual([
      "FACTURA_NO_LIBERADA",
      "FACTURA_NO_LIBERADA",
      "FACTURA_PARECIDA",
    ]);

    const bloqueado = await leer({ estado: "bloqueado" });
    expect(bloqueado.seleccion.compras).toBe(0);
    expect(bloqueado.seleccion.enEstadoCop).toBe("0");
    expect(codigos(bloqueado)).toEqual([
      "CUPO_EXCEDIDO",
      "FACTURA_NO_LIBERADA",
      "FACTURA_NO_LIBERADA",
    ]);

    const recibido = await leer({ estado: "recibido" });
    expect(compras(recibido)).toEqual([ids.a1]);
    expect(recibido.seleccion.enEstadoCop).toBe("20000000");
    expect(codigos(recibido)).toEqual(["ENTREGA_PARCIAL"]);
  });

  test("combinación: aportante y rubro sin compras sigue mostrando el bloqueo que los toca", async () => {
    const v = await leer({ aportante: gobernacion, rubro: claves.alojamiento });
    expect(v.filtro.ignorados).toEqual([]);
    expect(v.seleccion.compras).toBe(0);
    expect(v.porRubro).toEqual([]);
    expect(codigos(v)).toEqual(["CUPO_EXCEDIDO"]);
    const tres = await leer({
      aportante: gobernacion,
      rubro: claves.agua,
      estado: "facturado",
    });
    expect(compras(tres)).toEqual([ids.a1]);
    expect(tres.seleccion.enEstadoCop).toBe("10000000");
  });

  test("un pago detenido toca la compra dueña de su factura, aunque el pedido nombre otra o use mayúsculas", async () => {
    const v = await leer();
    const pagos = v.alertas.filter((a) => a.codigo === "FACTURA_NO_LIBERADA");
    expect(
      pagos.map((a) => [a.compraId, a.rubroClave, a.accion, a.decision]),
    ).toEqual([
      [ids.a3, claves.agua, "pago.girar", "bloqueado"],
      [ids.a3, claves.agua, "pago.girar", "bloqueado"],
    ]);
    // La compra ajena (A2, sin facturas) no las muestra; su rubro tampoco.
    const alojamiento = await leer({ rubro: claves.alojamiento });
    expect(codigos(alojamiento)).not.toContain("FACTURA_NO_LIBERADA");
    expect(v.compras.find((c) => c.compraId === ids.a2)?.facturas).toEqual([]);
  });

  test("la clave pública de un rubro sale de su nombre y vuelve al mismo rubro", async () => {
    // Cada clave es el slug de su nombre y los 32 primeros caracteres del
    // SHA-256 de su id: depende solo de su fila. Las dos «Agua» comparten
    // slug y se distinguen por la huella.
    for (const [nombre, slug] of [
      ["agua", "agua-y-saneamiento"],
      ["aguaBis", "agua-y-saneamiento"],
      ["alojamiento", "alojamiento-temporal"],
    ] as const) {
      const h = createHash("sha256").update(rubroIds[nombre]).digest("hex");
      expect(claves[nombre]).toBe(`${slug}-${h.slice(0, 32)}`);
    }
    expect(new Set(Object.values(claves)).size).toBe(3);
    for (const [nombre, clave] of Object.entries(claves)) {
      const v = await leer({ rubro: clave });
      expect([nombre, v.filtro.rubro?.rubroId, v.filtro.ignorados]).toEqual([
        nombre,
        rubroIds[nombre as keyof typeof rubroIds],
        [],
      ]);
      // Sin distinguir mayúsculas ni espacios alrededor.
      const mayusculas = await leer({ rubro: ` ${clave.toUpperCase()} ` });
      expect(mayusculas.filtro.rubro?.rubroId).toBe(v.filtro.rubro?.rubroId);
    }
    // El código ya no elige nada: se ignora como cualquier texto.
    for (const codigo of Object.values(CODIGOS)) {
      expect((await leer({ rubro: codigo })).filtro.ignorados).toEqual([
        "rubro",
      ]);
    }
  });

  test("el código de un rubro no sale en ninguna selección", async () => {
    const selecciones = [
      {},
      ...Object.values(claves).map((rubro) => ({ rubro })),
      ...ETAPAS_VISTA.map((estado) => ({ estado })),
      ...Object.values(claves).flatMap((rubro) =>
        ETAPAS_VISTA.map((estado) => ({ rubro, estado })),
      ),
      { aportante: gobernacion, rubro: claves.alojamiento },
      ...Object.values(CODIGOS).map((rubro) => ({ rubro })),
    ];
    for (const filtro of selecciones) {
      const pagina = JSON.stringify(
        (await leerPaginaPublica(ws, filtro))?.vista,
      );
      for (const codigo of Object.values(CODIGOS)) {
        expect([filtro, pagina.includes(codigo)]).toEqual([filtro, false]);
      }
    }
  });

  test("la clave se resuelve solo por la huella: el slug es decoración", async () => {
    const h = claves.agua.slice(-32);
    // Otro slug, o ninguno, con la misma huella: el mismo rubro.
    for (const clave of [`otro-nombre-${h}`, `-${h}`, `x-${h.toUpperCase()}`]) {
      expect((await leer({ rubro: clave })).filtro.rubro?.rubroId).toBe(
        rubroIds.agua,
      );
    }
    // El slug de un rubro real con una huella que no es de ninguno: se ignora.
    for (const clave of [
      "agua-y-saneamiento-00000000",
      "agua-y-saneamiento",
      `agua-y-saneamiento-${h.slice(0, 8)}`,
      `agua-y-saneamiento-${h.slice(0, 31)}`,
      `agua-y-saneamiento-${h}0`,
    ]) {
      const v = await leer({ rubro: clave });
      expect([clave, v.filtro.rubro, v.filtro.ignorados]).toEqual([
        clave,
        null,
        ["rubro"],
      ]);
    }
  });

  test("un enlace compartido no cambia de rubro: ni otro con el mismo nombre y un id menor, ni un cambio de nombre", async () => {
    const espacio = await base.crearWorkspace("Fondo de los enlaces");
    const { rubroId } = await accion(
      espacio,
      "rubro.crear",
      {
        codigo: "CC5544332211",
        nombre: "Agua y saneamiento",
        frente: "Atención",
        urgencia: 1,
        pisoBps: 0,
      },
      "coordinador",
    );
    const vista = async (filtro = {}) =>
      (await leerVistaPublica(espacio, filtro)) as VistaPublica;
    const [enlace] = (await vista()).opciones.rubros.map((r) => r.clave);
    expect(enlace).toMatch(/^agua-y-saneamiento-[0-9a-f]{32}$/);
    // El caso del revisor: otra línea cuyo nombre da el mismo slug, con un id
    // que ordena antes. Y otra sin una letra ni un número.
    await conTransaccion(async (tx) => {
      await tx.query(
        `insert into rubros (workspace_id, id, codigo, nombre, frente, urgencia, tope_bps, piso_bps)
         values ($1, '00000000-0000-4000-8000-000000000001', 'TI 11223344', 'Agua y saneamiento!', 'Atención', 1, 0, 0),
                ($1, '00000000-0000-4000-8000-000000000002', 'NIT 900111222', '¡¡ !!', 'Atención', 1, 0, 0)`,
        [espacio],
      );
      return { confirmar: true, valor: undefined };
    });
    const elegido = async (clave: string) =>
      (await vista({ rubro: clave })).filtro.rubro?.rubroId;
    expect(await elegido(enlace)).toBe(rubroId);
    const opciones = (await vista()).opciones.rubros;
    expect(opciones.map((r) => r.nombre).sort()).toEqual([
      "Agua y saneamiento",
      "Agua y saneamiento!",
      "Rubro sin nombre",
    ]);
    const sinNombre = opciones.find((r) => r.nombre === "Rubro sin nombre");
    expect(sinNombre?.clave).toMatch(/^sin-nombre-[0-9a-f]{32}$/);
    expect(await elegido(sinNombre?.clave ?? "")).toBe(
      "00000000-0000-4000-8000-000000000002",
    );
    // Cambio de nombre: el enlace viejo sigue en el mismo rubro, y la clave
    // nueva solo cambia la decoración.
    await conTransaccion(async (tx) => {
      await tx.query(
        "update rubros set nombre = 'Saneamiento básico' where id = $1",
        [rubroId],
      );
      return { confirmar: true, valor: undefined };
    });
    expect(await elegido(enlace)).toBe(rubroId);
    const nueva = (await vista()).opciones.rubros.find(
      (r) => r.nombre === "Saneamiento básico",
    )?.clave;
    expect(nueva).toBe(`saneamiento-basico-${enlace.slice(-32)}`);
    expect(JSON.stringify(await vista({ rubro: enlace }))).not.toMatch(
      /CC5544332211|TI 11223344|NIT 900111222/,
    );
  });

  test("un enlace emitido sigue eligiendo su rubro cuando llega otro cuya huella real empieza igual", async () => {
    // Dos UUID cuyos SHA-256 reales comparten los 8 primeros caracteres
    // (da62806f), hallados por búsqueda de cumpleaños sobre
    // crypto.randomUUID() (27 320 intentos). Es el caso del revisor: con una
    // clave de prefijo variable, el segundo rubro alargaba la del primero.
    const primero = "48fbbcc4-b803-4c86-b868-8a2ee28fb28a";
    const segundo = "6d78983d-bcf5-48be-981c-61cf5cb88791";
    const sha = (id: string) => createHash("sha256").update(id).digest("hex");
    expect([sha(primero).slice(0, 8), sha(segundo).slice(0, 8)]).toEqual([
      "da62806f",
      "da62806f",
    ]);
    const espacio = await base.crearWorkspace("Fondo de las huellas");
    const insertar = (id: string, codigo: string, nombre: string) =>
      conTransaccion(async (tx) => {
        await tx.query(
          `insert into rubros (workspace_id, id, codigo, nombre, frente, urgencia, tope_bps, piso_bps)
           values ($1, $2, $3, $4, 'Atención', 1, 0, 0)`,
          [espacio, id, codigo, nombre],
        );
        return { confirmar: true, valor: undefined };
      });
    const vista = async (filtro = {}) =>
      (await leerVistaPublica(espacio, filtro)) as VistaPublica;
    await insertar(primero, "C1", "Canal norte");
    const [enlace] = (await vista()).opciones.rubros.map((r) => r.clave);
    expect((await vista({ rubro: enlace })).filtro.rubro?.rubroId).toBe(
      primero,
    );
    await insertar(segundo, "C2", "Canal sur");
    // El mismo enlace, después: el mismo rubro, sin aviso. Y la clave
    // publicada del primero no cambió.
    const despues = await vista({ rubro: enlace });
    expect([despues.filtro.rubro?.rubroId, despues.filtro.ignorados]).toEqual([
      primero,
      [],
    ]);
    const claves = Object.fromEntries(
      despues.opciones.rubros.map((r) => [r.nombre, r.clave]),
    );
    expect(claves["Canal norte"]).toBe(enlace);
    expect(
      (await vista({ rubro: claves["Canal sur"] })).filtro.rubro?.rubroId,
    ).toBe(segundo);
    // La forma: 32 caracteres fijos de la huella, sin depender de la otra fila.
    expect(claves).toEqual({
      "Canal norte": `canal-norte-${sha(primero).slice(0, 32)}`,
      "Canal sur": `canal-sur-${sha(segundo).slice(0, 32)}`,
    });
  });

  test("clavesDeRubros: dos filas con la misma huella completa hacen fallar la lectura", () => {
    const huella = (id: string) =>
      id === "c"
        ? `abcdef01${"0".repeat(56)}`
        : `${"1".repeat(32)}${id.repeat(32)}`;
    const filas = [
      { id: "a", nombre: "Salud" },
      { id: "b", nombre: "Salud" },
      { id: "c", nombre: "!!!" },
    ];
    // «a» y «b» comparten los 32 caracteres de la clave: no se emite nada.
    expect(() => clavesDeRubros(filas, huella)).toThrow(/comparten la huella/);
    const unica = clavesDeRubros([filas[2]], huella);
    expect(unica.get("c")).toBe(`sin-nombre-abcdef01${"0".repeat(24)}`);
    expect(rubroDeClave(unica.get("c") ?? "", [filas[2]], huella)).toBe("c");
    expect(
      rubroDeClave("sin-nombre-abcdef01", [filas[2]], huella),
    ).toBeUndefined();
    expect(clavesDeRubros([{ id: "c", nombre: "Agua" }]).get("c")).toBe(
      `agua-${huellaSha256("c").slice(0, 32)}`,
    );
  });

  test("una sola instantánea: el total del encabezado y el de la vista no se separan con una escritura a mitad", async () => {
    const otro = await accion(
      ws,
      "actor.registrar",
      {
        nombre: "Cooperante a Mitad",
        tipo: "cooperante",
        nit: nit("900777888"),
      },
      "coordinador",
    );
    let escrito = false;
    usarPausaDeInstantaneaEnPruebas(async (consultas) => {
      // Después de la primera consulta (el tablero ya leyó el total), otra
      // conexión compromete un peso más.
      if (consultas === 1 && !escrito) {
        escrito = true;
        await accion(
          ws,
          "presupuesto.comprometer",
          { actorId: otro.actorId, montoCop: "1", soporte: "Un peso a mitad" },
          "coordinador",
        );
      }
    });
    try {
      const pagina = await leerPaginaPublica(ws);
      expect(escrito).toBe(true);
      expect(pagina?.tablero.totalComprometidoCop).toBe("100000000");
      expect(pagina?.vista.fondo.comprometidoCop).toBe("100000000");
      expect(pagina?.vista.opciones.aportantes.map((a) => a.nombre)).toEqual([
        "Ana Ruiz Donante",
        "Gobernación de la Colina",
      ]);
    } finally {
      usarPausaDeInstantaneaEnPruebas();
    }
    // Fuera de esa instantánea, el peso sí está: las dos cifras lo ven juntas.
    const despues = await leerPaginaPublica(ws);
    expect([
      despues?.tablero.totalComprometidoCop,
      despues?.vista.fondo.comprometidoCop,
    ]).toEqual(["100000001", "100000001"]);
  });

  test("rubro o estado desconocidos se ignoran y se dicen", async () => {
    const v = await leer({ rubro: "NO-EXISTE", estado: "disponible" });
    expect(v.filtro.ignorados).toEqual(["rubro", "estado"]);
    expect(v.seleccion.compras).toBe(3);
  });
});

describe("a qué compra toca una alerta: por el sujeto que exige el contrato de su acción", () => {
  test("cada acción de la ontología: su sujeto es el id que exige su contrato", () => {
    // Escrito a mano desde los contratos de `packages/ontology/src/acciones`.
    // Una acción nueva rompe esta prueba hasta que alguien la clasifique aquí.
    const esperado: Record<string, [string[], "compra" | "factura" | null]> = {
      "actor.registrar": [[], null],
      "agente.mensaje": [[], null],
      "agente.nota": [[], null],
      "agente.verificar": [[], null],
      "asignacion.anular": [["asignacionId"], "compra"],
      "asignacion.aprobar": [["asignacionId"], "compra"],
      "asignacion.crear": [["rubroId", "actorId"], null],
      "factura.registrar": [["asignacionId"], "compra"],
      "factura.resolver": [["facturaId"], "factura"],
      "factura.secop": [[], null],
      "necesidad.registrar": [[], null],
      "pago.girar": [["facturaId"], "factura"],
      "pago.secop": [[], null],
      "presupuesto.comprometer": [["actorId"], null],
      "presupuesto.retirar": [[], null],
      "proveedor.inscribir": [[], null],
      "proveedor.resolver": [[], null],
      "proveedor.verificar": [[], null],
      "recibido.registrar": [["asignacionId"], "compra"],
      "rubro.crear": [[], null],
      "sistema.ping": [[], null],
      "topes.definir": [[], null],
      "topes.reasignar": [[], null],
    };
    expect(ACCIONES.map((a) => a.id).sort()).toEqual(
      Object.keys(esperado).sort(),
    );
    for (const { id } of ACCIONES) {
      const real: unknown[] = [id, camposExigidos(id), sujetoDeAccion(id)];
      expect(real).toEqual([id, ...esperado[id]]);
    }
    expect(sujetoDeAccion("accion.inexistente")).toBeNull();
  });

  test("una aprobación detenida toca su compra aunque el pedido traiga la factura de otra", async () => {
    const otro = await base.crearWorkspace("Fondo del sujeto");
    const actor = async (nombre: string, numero: string) =>
      (
        await accion(
          otro,
          "actor.registrar",
          { nombre, tipo: "publico", nit: nit(numero) },
          "coordinador",
        )
      ).actorId;
    const alcaldia = await actor("Alcaldía del Sujeto", "800300400");
    const gobierno = await actor("Gobierno del Sujeto", "800500600");
    for (const actorId of [alcaldia, gobierno]) {
      await accion(
        otro,
        "presupuesto.comprometer",
        { actorId, montoCop: "50000000", soporte: "Soporte de prueba" },
        "coordinador",
      );
    }
    const { rubroId } = await accion(
      otro,
      "rubro.crear",
      {
        codigo: "R1",
        nombre: "Abrigo",
        frente: "Atención",
        urgencia: 1,
        pisoBps: 0,
      },
      "coordinador",
    );
    await accion(
      otro,
      "topes.definir",
      { reparto: [{ rubroId, bps: 10000 }], motivo: "Reparto inicial" },
      "coordinador",
    );
    const proveedor = async (
      razonSocial: string,
      numero: string,
      previos: number,
    ) =>
      (
        await accion(
          otro,
          "proveedor.inscribir",
          {
            nit: nit(numero),
            tipoPersona: "juridica",
            razonSocial,
            actividadCiiu: "3600",
            fechaConstitucion: "2015-05-02",
            representanteLegal: "Representante de prueba",
            beneficiariosFinales: ["Beneficiario de prueba"],
            contratosPrevios: previos,
          },
          "ordenador",
        )
      ).proveedorId;
    const habilitado = await proveedor(
      "Mantas del Valle S.A.S.",
      "901666777",
      3,
    );
    // Sin contratos previos: queda en revisión y no se puede aprobar.
    const enRevision = await proveedor("Abrigos Nuevos S.A.S.", "901888999", 0);
    const crear = (actorId: string, proveedorId: string) =>
      accion(
        otro,
        "asignacion.crear",
        {
          rubroId,
          actorId,
          proveedorId,
          concepto: "Objeto contractual secreto",
          municipio: "La Colina",
          montoCop: "10000000",
          cantidad: "10",
          unidad: "Unidad",
        },
        "ordenador",
      );
    // B: del Gobierno, aprobada y facturada.
    const b = (await crear(gobierno, habilitado)).asignacionId;
    await accion(otro, "asignacion.aprobar", { asignacionId: b }, "aprobador");
    const facturaB = await ejecutarAccion(
      otro,
      "factura.registrar",
      {
        asignacionId: b,
        nitEmisor: nit("901666777"),
        numero: "FS-1",
        cufe: "c".repeat(96),
        montoCop: "10000000",
        fecha: "2026-03-01",
      },
      "ordenador",
    );
    const idFacturaB = (facturaB.datos as { facturaId: string }).facturaId;
    // A: de la Alcaldía, con el proveedor en revisión.
    const a = (await crear(alcaldia, enRevision)).asignacionId;
    // La aprobación de A lleva de paso la factura de B en el pedido.
    const aprobacion = await ejecutarAccion(
      otro,
      "asignacion.aprobar",
      { asignacionId: a, facturaId: idFacturaB },
      "aprobador",
    );
    expect([
      aprobacion.decision,
      aprobacion.alertas.map((x) => x.codigo),
    ]).toEqual(["bloqueado", ["PROVEEDOR_SIN_PRECALIFICAR"]]);
    // Y un pago de la factura de B que nombra la compra A en el pedido: la
    // dirección contraria, resuelta por la factura.
    await ejecutarAccion(
      otro,
      "pago.girar",
      { facturaId: idFacturaB, asignacionId: a },
      "aprobador",
    );
    // C: de la Alcaldía, aprobada y facturada (otro importe: no es parecida).
    const c = (await crear(alcaldia, habilitado)).asignacionId;
    await accion(otro, "asignacion.aprobar", { asignacionId: c }, "aprobador");
    const facturaC = await ejecutarAccion(
      otro,
      "factura.registrar",
      {
        asignacionId: c,
        nitEmisor: nit("901666777"),
        numero: "FS-2",
        cufe: "d".repeat(96),
        montoCop: "8000000",
        fecha: "2026-04-15",
      },
      "ordenador",
    );
    const idFacturaC = (facturaC.datos as { facturaId: string }).facturaId;
    // El caso del revisor: recibidos de una compra con la factura de otra en
    // el pedido. El contrato de `recibido.registrar` exige `asignacionId`: su
    // sujeto es la compra, y la factura que el pedido traiga no cuenta.
    const recibido = (asignacionId: string, facturaId: string, quien: string) =>
      ejecutar({
        workspaceId: otro,
        actionId: "recibido.registrar",
        payload: {
          asignacionId,
          facturaId,
          cantidadEsperada: "10",
          cantidadRecibida: "5",
          receptor: "Receptora de prueba",
          canal: "web",
          evidencia: { acta: "Acta de prueba" },
        },
        usuario: { rol: "receptor", id: quien },
        mode: "commit",
        idempotencyKey: llaveDePrueba(crypto.randomUUID()),
      });
    const recibidos = [
      // Con datos propios (ENTREGA_PARCIAL nombra B).
      await recibido(b, idFacturaC, "receptor"),
      // Sin datos propios: quien pidió la compra no puede recibirla.
      await recibido(b, idFacturaC, "ordenador"),
      // La otra dirección: C con la factura de B.
      await recibido(c, idFacturaB, "ordenador"),
    ];
    expect(recibidos.map((r) => r.alertas.map((x) => x.codigo))).toEqual([
      ["ENTREGA_PARCIAL"],
      ["SEGREGACION_DE_FUNCIONES"],
      ["SEGREGACION_DE_FUNCIONES"],
    ]);

    const v = await leerVistaPublica(otro);
    const porCodigo = (codigo: string) =>
      v?.alertas
        .filter((x) => x.codigo === codigo)
        .map((x) => [x.accion, x.compraId]);
    expect(porCodigo("PROVEEDOR_SIN_PRECALIFICAR")).toEqual([
      ["asignacion.aprobar", a],
    ]);
    const pagoDetenido = v?.alertas.filter((x) => x.accion === "pago.girar");
    expect(pagoDetenido?.length).toBeGreaterThan(0);
    for (const x of pagoDetenido ?? []) expect(x.compraId).toBe(b);
    expect(
      v?.alertas
        .filter((x) => x.accion === "recibido.registrar")
        .map((x) => [x.codigo, x.compraId]),
    ).toEqual([
      ["ENTREGA_PARCIAL", b],
      ["SEGREGACION_DE_FUNCIONES", b],
      ["SEGREGACION_DE_FUNCIONES", c],
    ]);
    // Bajo el Gobierno (dueño de B) no aparece la aprobación de A.
    const soloGobierno = await leerVistaPublica(otro, { aportante: gobierno });
    expect(soloGobierno?.alertas.map((x) => x.accion)).not.toContain(
      "asignacion.aprobar",
    );
    const soloAlcaldia = await leerVistaPublica(otro, { aportante: alcaldia });
    expect(
      soloAlcaldia?.alertas
        .filter((x) => x.accion === "asignacion.aprobar")
        .map((x) => x.compraId),
    ).toEqual([a]);
  });
});
