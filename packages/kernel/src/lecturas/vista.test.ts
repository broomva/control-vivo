/**
 * Vista Ciudadana con filtros, con el estado construido solo con acciones
 * (`ejecutar`) sobre PostgreSQL real en un esquema desechable. Fija que los
 * filtros recortan todo de forma consistente, que las cifras cuadran con el
 * tablero y con el flujo, y que nada nombra a una persona natural.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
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
  clavesDeRubros,
  ETAPAS_VISTA,
  leerPaginaPublica,
  leerVistaPublica,
  SUJETO_DE_ACCION,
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

  test("ninguna persona natural, documento ni objeto del contrato sale de la lectura", async () => {
    const v = await leer();
    expect(v.opciones.aportantes.map((a) => a.nombre)).toEqual([
      "Gobernación de la Colina",
    ]);
    const a2 = v.compras.find((c) => c.compraId === ids.a2);
    expect(a2?.aportante).toEqual({
      nombre: "Personas naturales",
      publico: false,
    });
    expect(a2?.proveedor).toEqual({
      nombre: "Personas naturales",
      publico: false,
    });
    expect(v.compras.find((c) => c.compraId === ids.a1)?.proveedor).toEqual({
      nombre: "Aguas de la Colina S.A.S.",
      publico: true,
    });
    const texto = JSON.stringify(v);
    for (const prohibido of [
      "Ana Ruiz",
      "Pedro",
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

  test("un aportante no publicable se ignora igual que uno inexistente", async () => {
    const todo = await leer();
    for (const aportante of [donante, crypto.randomUUID(), "no-es-un-id"]) {
      const v = await leer({ aportante });
      expect(v.filtro.ignorados).toEqual(["aportante"]);
      expect({ ...v, filtro: todo.filtro }).toEqual(todo);
    }
  });

  test("rubro y estado recortan compras, cifras y alertas", async () => {
    const alojamiento = await leer({ rubro: claves.alojamiento });
    expect(compras(alojamiento)).toEqual([ids.a2]);
    expect(alojamiento.porRubro.map((r) => r.clave)).toEqual([
      "alojamiento-temporal",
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
    // Las tres claves son distintas; las dos «Agua» se distinguen con «-2».
    expect(Object.values(claves).sort()).toEqual([
      "agua-y-saneamiento",
      "agua-y-saneamiento-2",
      "alojamiento-temporal",
    ]);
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

  test("clavesDeRubros: un nombre que ya termina en «-2» conserva su clave", () => {
    const c = clavesDeRubros([
      { id: "c", nombre: "Salud 2" },
      { id: "a", nombre: "Salud" },
      { id: "b", nombre: "SALUD" },
    ]);
    expect([c.get("a"), c.get("b"), c.get("c")]).toEqual([
      "salud",
      "salud-3",
      "salud-2",
    ]);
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

describe("a qué compra toca una alerta: por el sujeto de su acción", () => {
  test("la tabla cubre las acciones de compra, factura, recibido y pago, y nada más", () => {
    const esperado = Object.fromEntries(
      ACCIONES.map((a) => a.id)
        .filter((id) => /^(asignacion|factura|recibido|pago)\./.test(id))
        .map((id) => [id, id.startsWith("asignacion.") ? "compra" : "factura"]),
    );
    expect({ ...SUJETO_DE_ACCION } as Record<string, string>).toEqual(esperado);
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
