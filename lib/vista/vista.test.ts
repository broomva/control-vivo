/**
 * La Vista Ciudadana con filtros sobre el escenario de demostración real
 * (semilla + 46 pasos) en un esquema desechable: la frase de cada selección,
 * los enlaces y que el HTML no lleve ni un documento, ni un mensaje
 * guardado, ni el texto libre de una acción.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  conLectura,
  conTransaccion,
  ejecutar,
  listarActores,
  listarAsignaciones,
} from "@control-vivo/kernel";
import { digitoVerificacionNit } from "@control-vivo/ontology";
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  Alertas,
  Compras,
  Elegido,
  Etapas,
  Filtros,
  PorRubro,
} from "@/components/vista/vista";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../packages/kernel/src/pruebas";
import { correrEscenario } from "../../scripts/demo/escenario";
import { WORKSPACE_DEMO } from "../sesion";
import {
  CONDICIONES,
  enlaceVista,
  hechoDe,
  leerVistaCiudadana,
  OBJETOS,
  REGLA_NO_CATALOGADA,
  reglaDe,
  type VistaCiudadana,
} from ".";

const RAIZ = join(import.meta.dir, "../..");
let base: BaseDePrueba;
const actores: Record<string, string> = {};

function html(datos: VistaCiudadana) {
  return renderToStaticMarkup(
    createElement(
      Fragment,
      null,
      createElement(Filtros, { datos }),
      createElement(Elegido, { datos }),
      createElement(Etapas, {
        datos,
        etapas: datos.vista.seleccion.etapas,
        total: datos.vista.seleccion.asignadoCop,
      }),
      createElement(PorRubro, { datos }),
      createElement(Compras, { datos }),
      createElement(Alertas, { datos }),
    ),
  );
}

async function vista(parametros: Record<string, string>) {
  const datos = await leerVistaCiudadana(WORKSPACE_DEMO, parametros);
  if (!datos) throw new Error("sin espacio");
  return datos;
}

beforeAll(async () => {
  base = await prepararBaseDePrueba();
  const semilla = Bun.spawn(["bun", "packages/kernel/scripts/seed.ts"], {
    cwd: RAIZ,
    env: { ...process.env, CONTROL_VIVO_SCHEMA: base.esquema },
    stdout: "pipe",
    stderr: "pipe",
  });
  if ((await semilla.exited) !== 0) {
    throw new Error(await new Response(semilla.stderr).text());
  }
  const corrida = await correrEscenario({ hoy: "2026-12-12" });
  expect(corrida.ok).toBe(true);
  // Un privado con documento de forma de NIT de empresa y un aporte.
  const numero = "901999556";
  const { datos } = await ejecutar({
    workspaceId: WORKSPACE_DEMO,
    actionId: "actor.registrar",
    payload: {
      nombre: "Persona Privada de Prueba",
      tipo: "privado",
      nit: `${numero}-${digitoVerificacionNit(numero)}`,
    },
    mode: "commit",
    idempotencyKey: llaveDePrueba("vista-privado"),
    usuario: { id: "prueba-coordinador", rol: "coordinador" },
  });
  await ejecutar({
    workspaceId: WORKSPACE_DEMO,
    actionId: "presupuesto.comprometer",
    payload: {
      actorId: (datos as { actorId: string }).actorId,
      montoCop: "1000000",
      soporte: "Carta privada de prueba",
    },
    mode: "commit",
    idempotencyKey: llaveDePrueba("vista-privado-aporte"),
    usuario: { id: "prueba-coordinador", rol: "coordinador" },
  });
  for (const a of await listarActores(WORKSPACE_DEMO)) {
    actores[a.nombre] = a.actorId;
  }
}, 120_000);

afterAll(async () => {
  await base.cerrar();
});

describe("Vista Ciudadana con filtros sobre el escenario", () => {
  test("sin filtro: la frase del fondo entero", async () => {
    const d = await vista({});
    expect(d.frase).toBe(
      "Todo el fondo: $ 851.000.000 comprometidos por los aportantes; $ 262.500.000 asignados a 6 compras y $ 588.500.000 aún sin asignar.",
    );
    expect(d.significa).toEqual([]);
    expect(d.avisos).toEqual([]);
  });

  test("un aportante: su compromiso, sus compras y qué clase de atribución es", async () => {
    const manos = actores["Fundación Manos Solidarias (demo)"];
    const d = await vista({ aportante: manos });
    expect(d.seleccion.aportante).toBe(manos);
    expect(d.frase).toBe(
      "Fundación Manos Solidarias (demo) tiene $ 250.000.000 comprometidos en el fondo común. 1 compra registrada a su nombre suma $ 90.000.000 asignados.",
    );
    expect(d.significa[0]).toContain("fondo común");
    expect(d.compras.map((c) => c.rubroNombre)).toEqual(["Alimentación"]);
    // El recibido parcial del escenario, con su cantidad.
    expect(d.compras[0].entrega).toBe("1.200 de 2.000");
  });

  test("combinación sin compras: lo dice con «No hay»", async () => {
    const d = await vista({
      aportante: actores["Fundación Manos Solidarias (demo)"],
      rubro: "SALUD",
      estado: "pagado",
    });
    expect(d.frase).toBe(
      "Fundación Manos Solidarias (demo) tiene $ 250.000.000 comprometidos en el fondo común. No hay compras registradas a nombre de Fundación Manos Solidarias (demo) en Salud con dinero pagado.",
    );
    const h = html(d);
    expect(h).toContain("No hay compras en esta selección.");
    expect(h).toContain("No hay alertas abiertas en esta selección.");
  });

  test("estado: la frase dice cuánto está en esa etapa", async () => {
    const d = await vista({ estado: "pagado" });
    expect(d.frase).toBe(
      "3 compras tienen dinero pagado: $ 154.000.000 de $ 190.000.000 asignados.",
    );
    expect(d.significa).toEqual([
      "El pago se giró después de la factura y la entrega.",
    ]);
  });

  test("bloqueado: sin dinero detenido, la frase cuenta los intentos que las reglas pararon", async () => {
    const d = await vista({ estado: "bloqueado" });
    const bloqueos = d.alertas.filter((a) => a.nivel === "bloqueo").length;
    expect(bloqueos).toBeGreaterThan(0);
    expect(d.frase).toBe(
      `No hay compras con dinero detenido por una regla. Las reglas detuvieron ${bloqueos} intentos antes de mover el dinero; están en «Alertas abiertas».`,
    );
    expect(d.alertas.every((a) => a.nivel === "bloqueo")).toBe(true);
  });

  test("un privado, un id inventado o un valor raro: no se aplica y se dice", async () => {
    const todo = await vista({});
    for (const aportante of [
      actores["Persona Privada de Prueba"],
      crypto.randomUUID(),
      "<script>",
    ]) {
      const d = await vista({ aportante });
      expect(d.seleccion.aportante).toBeNull();
      expect(d.frase).toBe(todo.frase);
      expect(d.avisos).toEqual([
        "El aportante pedido en el enlace no corresponde a ninguno publicado; no se aplicó.",
      ]);
      expect(html(d)).not.toContain("Persona Privada");
    }
    const raro = await vista({ rubro: "NADA", estado: "x", compra: "y" });
    expect(raro.avisos).toHaveLength(3);
  });

  test("compra: se abre la pedida, también con el id en mayúsculas, y explica «a nombre de»", async () => {
    const asignaciones = await listarAsignaciones(WORKSPACE_DEMO);
    const viva = asignaciones.find((a) => a.estado !== "anulada");
    const id = viva?.asignacionId ?? "";
    for (const pedida of [id, id.toUpperCase()]) {
      const d = await vista({ compra: pedida });
      expect(d.seleccion.compra).toBe(id);
      expect(d.avisos).toEqual([]);
      expect(html(d)).toContain("<details open");
      // Sin aportante elegido, la compra abierta igual explica la atribución.
      expect(d.significa.some((t) => t.includes("fondo común"))).toBe(true);
    }
  });

  test("una sola lectura: el total del encabezado y el de la vista vienen de la misma instantánea", async () => {
    const d = await vista({});
    expect(d.tablero.totalComprometidoCop).toBe(d.vista.fondo.comprometidoCop);
    expect(d.tablero.alertasAbiertas).toBe(d.vista.alertas.length);
  });

  test("ningún documento, mensaje guardado ni texto libre llega al HTML", async () => {
    const { mensajes, conceptos, nits, municipios } = await conLectura(
      async (tx) => {
        const al = await tx.query<{ mensaje: string }>(
          "select mensaje from alertas where workspace_id = $1",
          [WORKSPACE_DEMO],
        );
        const asig = await tx.query<{ concepto: string; municipio: string }>(
          "select concepto, municipio from asignaciones where workspace_id = $1",
          [WORKSPACE_DEMO],
        );
        const doc = await tx.query<{ nit: string }>(
          `select nit from actores where workspace_id = $1
           union all select nit from proveedores where workspace_id = $1
           union all select nit_emisor from facturas where workspace_id = $1`,
          [WORKSPACE_DEMO],
        );
        return {
          mensajes: al.rows.map((r) => r.mensaje),
          conceptos: asig.rows.map((r) => r.concepto),
          nits: doc.rows.map((r) => r.nit),
          municipios: asig.rows.map((r) => r.municipio),
        };
      },
    );
    expect(mensajes.length).toBeGreaterThan(0);
    const selecciones: Record<string, string>[] = [
      {},
      { estado: "bloqueado" },
      { rubro: "EDUCACION" },
      { aportante: actores["Fondo Público de Emergencias (demo)"] },
    ];
    for (const parametros of selecciones) {
      const h = html(await vista(parametros));
      for (const texto of [...mensajes, ...conceptos, ...nits]) {
        expect([texto, h.includes(texto)]).toEqual([texto, false]);
      }
      // Sin el número del documento, con o sin dígito de verificación.
      for (const n of nits) {
        expect(h.includes(n.split("-")[0])).toBe(false);
      }
      // El municipio escrito no se publica tal cual: solo DIVIPOLA o «no catalogado».
      for (const m of municipios) {
        if (m.includes("(demo)")) expect(h.includes(m)).toBe(false);
      }
    }
  });

  test("cada código conocido, con cada acción y cada decisión, dice lo que se registró", () => {
    const decisiones = [
      ["bloqueado", /^Se detuvo /],
      ["revision", / quedó en revisión: /],
      ["permitido", / se registró con /],
    ] as const;
    const acciones = [...Object.keys(OBJETOS), null, "accion.desconocida"];
    for (const codigo of Object.keys(CONDICIONES)) {
      for (const accion of acciones) {
        for (const [decision, forma] of decisiones) {
          for (const nivel of ["bloqueo", "revision", "aviso"] as const) {
            const hecho = hechoDe({ codigo, accion, decision, nivel });
            expect([codigo, accion, decision, forma.test(hecho)]).toEqual([
              codigo,
              accion,
              decision,
              true,
            ]);
            expect(hecho.endsWith(`${CONDICIONES[codigo]}.`)).toBe(true);
            // Nunca otra decisión que la registrada.
            if (decision !== "bloqueado") expect(hecho).not.toMatch(/detuvo/);
            if (decision !== "revision")
              expect(hecho).not.toMatch(/quedó en revisión/);
          }
        }
      }
      expect(reglaDe(codigo)).toBe(codigo);
    }
    // Lo que la revisión encontró: ya no se afirma una factura donde no la hay.
    expect(
      hechoDe({
        codigo: "PROVEEDOR_SIN_PRECALIFICAR",
        accion: "asignacion.aprobar",
        decision: "bloqueado",
        nivel: "bloqueo",
      }),
    ).toBe(
      "Se detuvo la aprobación de una compra: el proveedor no estaba precalificado.",
    );
    expect(
      hechoDe({
        codigo: "SOBRECOSTO",
        accion: "asignacion.crear",
        decision: "bloqueado",
        nivel: "bloqueo",
      }),
    ).toBe(
      "Se detuvo una asignación: el precio unitario superaba varias veces la mediana de referencia.",
    );
  });

  test("un código guardado que no está en el catálogo no se publica", async () => {
    const codigo = "LEGADO_SECRETO_Q7";
    const mensaje = "Mensaje legado que no se publica";
    await conTransaccion(async (tx) => {
      await tx.query(
        `insert into alertas (workspace_id, nivel, codigo, mensaje)
         values ($1, 'revision', $2, $3)`,
        [WORKSPACE_DEMO, codigo, mensaje],
      );
      return { confirmar: true, valor: undefined };
    });
    expect(reglaDe(codigo)).toBe(REGLA_NO_CATALOGADA);
    const selecciones: Record<string, string>[] = [
      {},
      { estado: "en-revision" },
    ];
    for (const parametros of selecciones) {
      const d = await vista(parametros);
      const legado = d.alertas.find((a) => a.regla === REGLA_NO_CATALOGADA);
      expect(legado?.hecho).toBe(
        "Una operación quedó en revisión por una regla.",
      );
      const h = html(d);
      expect(h).toContain(REGLA_NO_CATALOGADA);
      expect(h).not.toContain(codigo);
      expect(h).not.toContain(mensaje);
      expect(JSON.stringify(d.alertas)).not.toContain(codigo);
    }
  });

  test("los enlaces llevan la selección en la dirección, sin lo vacío", () => {
    expect(enlaceVista({})).toBe("/#vista");
    expect(
      enlaceVista({ aportante: "a", rubro: undefined, estado: "en-revision" }),
    ).toBe("/?aportante=a&estado=en-revision#vista");
    expect(enlaceVista({ compra: "c" }, "compra-c")).toBe(
      "/?compra=c#compra-c",
    );
  });
});
