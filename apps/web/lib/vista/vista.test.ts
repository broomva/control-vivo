/**
 * La Vista Ciudadana con filtros sobre el escenario de demostración real
 * (semilla + 46 pasos) en un esquema desechable: la frase de cada selección,
 * los enlaces y que el HTML no lleve ni un documento, ni un mensaje
 * guardado, ni el texto libre de una acción.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  conLectura,
  conTransaccion,
  ejecutar,
  listarActores,
  listarAsignaciones,
} from "@control-vivo/kernel";
import { digitoVerificacionNit } from "@control-vivo/ontology";
import Link from "next/link";
import {
  createElement,
  Fragment,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RutasControl } from "@/components/rutas-control";
import {
  Alertas,
  Compras,
  DescargaOcds,
  Elegido,
  ENLACE_OCDS,
  Etapas,
  Filtros,
  MetricaDelReto,
  PorRubro,
  TITULO_METRICA,
} from "@/components/vista/vista";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../../../packages/kernel/src/pruebas";
import { correrEscenario } from "../../../../scripts/demo/escenario";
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

const RAIZ = join(import.meta.dir, "../../../..");
let base: BaseDePrueba;
const actores: Record<string, string> = {};
/**
 * El caso del revisor: un rubro con nombre neutro y un número de documento
 * en su código. El nombre se publica; el código, nunca.
 */
const RUBRO_NEUTRO = { codigo: "CC1098765432", nombre: "Apoyo complementario" };

function arbolVista(datos: VistaCiudadana) {
  return createElement(
    Fragment,
    null,
    createElement(Filtros, { datos }),
    createElement(Elegido, { datos }),
    createElement(MetricaDelReto, { datos }),
    createElement(Etapas, {
      datos,
      etapas: datos.vista.seleccion.etapas,
      total: datos.vista.seleccion.asignadoCop,
    }),
    createElement(PorRubro, { datos }),
    createElement(Compras, { datos }),
    createElement(Alertas, { datos }),
  );
}

function html(datos: VistaCiudadana) {
  return renderToStaticMarkup(arbolVista(datos));
}

/**
 * Lo que viaja en la carga de React Server Components: cada elemento con su
 * llave y sus props (sin hijos), con los componentes del servidor resueltos.
 * Las props de Link y RutasControl cruzan el límite de cliente tal cual.
 */
function cargaRsc(nodo: ReactNode): string[] {
  const salida: string[] = [];
  const visitar = (n: ReactNode) => {
    if (Array.isArray(n)) return n.forEach(visitar);
    if (!isValidElement(n)) {
      if (typeof n === "string" || typeof n === "number") salida.push(`${n}`);
      return;
    }
    const el = n as ReactElement<Record<string, unknown>>;
    const { children, ...props } = el.props;
    if (
      typeof el.type === "function" &&
      el.type !== Link &&
      el.type !== RutasControl
    ) {
      salida.push(JSON.stringify({ llave: el.key }));
      return visitar((el.type as (p: unknown) => ReactNode)(el.props));
    }
    salida.push(JSON.stringify({ llave: el.key, props }));
    visitar(children as ReactNode);
  };
  visitar(nodo);
  return salida;
}

async function vista(parametros: Record<string, string>) {
  const datos = await leerVistaCiudadana(WORKSPACE_DEMO, parametros);
  if (!datos) throw new Error("sin espacio");
  return datos;
}

/** La clave de un rubro, tomada de la lectura como la toma quien enlaza. */
async function claveDe(nombre: string) {
  const opcion = (await vista({})).vista.opciones.rubros.find(
    (r) => r.nombre === nombre,
  );
  if (!opcion) throw new Error(`sin rubro ${nombre}`);
  return opcion.clave;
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
  const rubro = await ejecutar({
    workspaceId: WORKSPACE_DEMO,
    actionId: "rubro.crear",
    payload: { ...RUBRO_NEUTRO, frente: "Atención", urgencia: 4, pisoBps: 0 },
    mode: "commit",
    idempotencyKey: llaveDePrueba("vista-rubro-neutro"),
    usuario: { id: "prueba-coordinador", rol: "coordinador" },
  });
  expect(rubro.decision).toBe("permitido");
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
      rubro: await claveDe("Salud"),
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

  test("un id inventado o un valor raro: no se aplica y se dice", async () => {
    const todo = await vista({});
    for (const aportante of [crypto.randomUUID(), "<script>"]) {
      const d = await vista({ aportante });
      expect(d.seleccion.aportante).toBeNull();
      expect(d.frase).toBe(todo.frase);
      expect(d.avisos).toEqual([
        "El aportante pedido en el enlace no corresponde a ninguno publicado; no se aplicó.",
      ]);
      expect(html(d)).toContain("Persona Privada");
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

  test("la meta del reto sobre el escenario: el número llega al HTML y las causas cuadran", async () => {
    const d = await vista({});
    const m = d.vista.metrica;
    expect(m).toEqual({
      asignadoCop: "262500000",
      vinculadoCop: "154000000",
      porcentajeBps: 5866,
      faltante: {
        proveedorNoValidadoCop: "0",
        rubroCongeladoCop: "0",
        compraEnRevisionCop: "0",
        facturaEnRevisionCop: "0",
        sinFacturaCop: "32500000",
        sinRecibidoCop: "76000000",
      },
      pagado: { totalCop: "154000000", vinculadoCop: "154000000" },
    });
    expect(m.pagado.totalCop).toBe(d.vista.seleccion.etapas.pagado);
    const suma = [m.vinculadoCop, ...Object.values(m.faltante)].reduce(
      (s, v) => s + BigInt(v),
      0n,
    );
    expect(suma.toString()).toBe(m.asignadoCop);
    expect(m.asignadoCop).toBe(d.vista.seleccion.asignadoCop);
    const h = html(d);
    expect(h).toContain(TITULO_METRICA);
    expect(h).toContain(`data-metrica="${m.porcentajeBps}"`);
    expect(h).toContain("58,66 %");
    expect(h).toContain("Mide los registros de esta plataforma");
    expect(h).not.toContain("Calculado solo sobre la selección");
    // Con un filtro, la meta sigue la selección y lo dice.
    const filtrada = await vista({ rubro: await claveDe("Educación") });
    expect(filtrada.vista.metrica.asignadoCop).toBe(
      filtrada.vista.seleccion.asignadoCop,
    );
    expect(html(filtrada)).toContain("Calculado solo sobre la selección");
  });

  test("la descarga en OCDS está en el bloque de SECOP, antes de los contratos", () => {
    const enlace = renderToStaticMarkup(createElement(DescargaOcds));
    expect(enlace).toContain(`href="${ENLACE_OCDS}?reserva=personas"`);
    expect(enlace).toContain("download");
    expect(enlace).toContain("Descargar compras en OCDS 1.1 (JSON)");
    const pagina = readFileSync(
      join(RAIZ, "apps/web/components/vista/secop.tsx"),
      "utf8",
    );
    const posicion = pagina.indexOf("<DescargaOcds />");
    expect(posicion).toBeGreaterThan(pagina.indexOf('id="expedientes"'));
    expect(posicion).toBeLessThan(pagina.indexOf("<Contratos"));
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
      { rubro: await claveDe("Educación") },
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
      "Se detuvo una asignación: el precio unitario superaba el umbral de sobrecosto sobre la mediana de referencia.",
    );
  });

  test("un código conocido con espacios o en minúsculas es el mismo código, publicado en su forma canónica", () => {
    for (const guardado of [
      " PROVEEDOR_SIN_PRECALIFICAR",
      "PROVEEDOR_SIN_PRECALIFICAR ",
      "proveedor_sin_precalificar",
      "\tProveedor_Sin_Precalificar\n",
    ]) {
      expect(reglaDe(guardado)).toBe("PROVEEDOR_SIN_PRECALIFICAR");
      expect(
        hechoDe({
          codigo: guardado,
          accion: "asignacion.aprobar",
          decision: "bloqueado",
          nivel: "bloqueo",
        }),
      ).toBe(
        "Se detuvo la aprobación de una compra: el proveedor no estaba precalificado.",
      );
    }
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
      // La etiqueta una sola vez, sin «Regla Regla».
      expect(h).not.toContain("Regla Regla");
      expect(h).not.toContain(codigo);
      expect(h).not.toContain(mensaje);
      expect(JSON.stringify(d.alertas)).not.toContain(codigo);
    }
  });

  test("el código de un rubro no sale ni en el HTML ni en la carga RSC, en ninguna selección", async () => {
    const todo = await vista({});
    const claves = todo.vista.opciones.rubros.map((r) => r.clave);
    // Cada valor de `rubro`: el slug del nombre y 32 caracteres de huella. Se
    // toma de la lectura, nunca se construye a mano.
    expect(claves.map((c) => c.replace(/-[0-9a-f]{32}$/, ""))).toEqual([
      "agua-y-saneamiento",
      "alimentacion",
      "salud",
      "alojamiento-temporal",
      "ayuda-humanitaria-no-alimentaria",
      "remocion-de-escombros-y-demoliciones",
      "servicios-publicos-y-energia",
      "vias-y-transporte",
      "apoyo-complementario",
      "educacion",
      "logistica-y-operacion",
      "reserva",
    ]);
    const codigos = await conLectura(async (tx) =>
      (
        await tx.query<{ codigo: string }>(
          "select codigo from rubros where workspace_id = $1",
          [WORKSPACE_DEMO],
        )
      ).rows.map((r) => r.codigo),
    );
    expect(codigos).toContain(RUBRO_NEUTRO.codigo);
    const compra = todo.compras[0]?.compraId;
    const selecciones: Record<string, string>[] = [
      {},
      ...claves.map((rubro) => ({ rubro })),
      ...todo.vista.opciones.estados.map((estado) => ({ estado })),
      { rubro: await claveDe("Apoyo complementario"), estado: "asignado" },
      {
        aportante: actores["Fondo Público de Emergencias (demo)"],
        rubro: await claveDe("Salud"),
      },
      { compra },
      { rubro: RUBRO_NEUTRO.codigo },
    ];
    for (const parametros of selecciones) {
      const d = await vista(parametros);
      const h = html(d);
      const rsc = cargaRsc(arbolVista(d)).join("\n");
      expect(rsc).toContain("apoyo-complementario");
      // El número del documento no sale; los códigos estatutarios, tampoco.
      expect([
        parametros,
        h.includes("1098765432"),
        rsc.includes("1098765432"),
      ]).toEqual([parametros, false, false]);
      for (const codigo of codigos) {
        expect([
          parametros,
          codigo,
          new RegExp(`\\b${codigo}\\b`).test(rsc),
        ]).toEqual([parametros, codigo, false]);
      }
    }
  });

  test("ida y vuelta: la clave de cada rubro elige ese mismo rubro, y el código no elige nada", async () => {
    const todo = await vista({});
    for (const opcion of todo.vista.opciones.rubros) {
      const d = await vista({ rubro: opcion.clave });
      expect([
        opcion.clave,
        d.seleccion.rubro,
        d.vista.filtro.rubro?.nombre,
      ]).toEqual([opcion.clave, opcion.clave, opcion.nombre]);
      // Los enlaces de la página llevan la clave, nunca otro valor.
      expect(html(d)).toContain(`rubro=${opcion.clave}`);
    }
    const porCodigo = await vista({ rubro: RUBRO_NEUTRO.codigo });
    expect(porCodigo.seleccion.rubro).toBeNull();
    expect(porCodigo.avisos).toHaveLength(1);
  });

  test("los enlaces llevan la selección en la dirección, sin lo vacío", () => {
    expect(enlaceVista({})).toBe("/vista#vista");
    expect(
      enlaceVista({ aportante: "a", rubro: undefined, estado: "en-revision" }),
    ).toBe("/vista?aportante=a&estado=en-revision#vista");
    expect(enlaceVista({ compra: "c" }, "compra-c")).toBe(
      "/vista?compra=c#compra-c",
    );
  });
});

/**
 * Textos en mayúsculas de las fuentes del kernel y de la ontología que NO son
 * códigos de alerta, con el porqué. Todo otro código de esas fuentes debe
 * tener su condición en `CONDICIONES`: una regla nueva sin condición rompe
 * esta prueba antes de llegar a `main`.
 */
const NO_SON_ALERTAS: Record<string, string> = {
  ...Object.fromEntries(
    [
      "AGUA",
      "ALIMENTACION",
      "ALOJAMIENTO",
      "AYUDA_NO_ALIMENTARIA",
      "EDUCACION",
      "ESCOMBROS",
      "LOGISTICA",
      "SALUD",
      "SERVICIOS",
      "VIAS",
    ].map((c) => [c, "código estatutario de rubro"]),
  ),
  BEGIN: "SQL",
  COMMIT: "SQL",
  ROLLBACK: "SQL",
  POST: "método HTTP",
  NFKC: "forma de normalización Unicode",
  DIAN: "nombre de una fuente",
  RUES: "nombre de una fuente",
  ACTIVA: "estado de matrícula en RUES",
  ...Object.fromEntries(
    [
      "ACCION_DESCONOCIDA",
      "ACCION_SIN_IMPLEMENTAR",
      "ENTRADA_INVALIDA",
      "ROL_NO_AUTORIZADO",
      "WORKSPACE_DESCONOCIDO",
      "IDEMPOTENCIA_EN_CONFLICTO",
    ].map((c) => [c, "rechazo del ejecutor: va en `error`, no en `alertas`"]),
  ),
  ...Object.fromEntries(
    [
      "NIT_NO_ADMITIDO",
      "TIPO_PERSONA_NO_ADMITIDO",
      "CONSULTA_NO_AUTORIZADA",
      "SOLICITUD_INVALIDA",
      "CUOTA_AGOTADA",
      "CUOTA_NO_DISPONIBLE",
      "TIEMPO_AGOTADO",
      "ERROR_DE_RED",
      "RESPUESTA_INVALIDA",
      "HTTP_429",
      "HTTP_4XX",
      "HTTP_5XX",
      "HTTP_INESPERADO",
    ].map((c) => [
      c,
      "motivo de una consulta no disponible: va en los datos de VERIFICACION_NO_DISPONIBLE",
    ]),
  ),
  SIN_BANDA: "motivo en los datos de PRECIO_SIN_COMPARAR",
  POCAS_FILAS: "motivo en los datos de PRECIO_SIN_COMPARAR",
  FALTAN_DATOS: "motivo en los datos de PRECIO_SIN_COMPARAR",
};

function codigosEnFuentes(): Set<string> {
  const codigos = new Set<string>();
  for (const raiz of ["packages/kernel/src", "packages/ontology/src"]) {
    const archivos = readdirSync(join(RAIZ, raiz), {
      recursive: true,
    }) as string[];
    for (const archivo of archivos) {
      if (!archivo.endsWith(".ts") || archivo.endsWith(".test.ts")) continue;
      const texto = readFileSync(join(RAIZ, raiz, archivo), "utf8");
      for (const [, codigo] of texto.matchAll(/["']([A-Z][A-Z0-9_]{3,})["']/g))
        codigos.add(codigo);
    }
  }
  return codigos;
}

describe("el catálogo de condiciones no se separa del kernel", () => {
  test("cada código que el kernel o la ontología pueden registrar tiene su condición", () => {
    const fuentes = codigosEnFuentes();
    const sinCondicion = [...fuentes]
      .filter((c) => !Object.hasOwn(CONDICIONES, c))
      .filter((c) => !Object.hasOwn(NO_SON_ALERTAS, c))
      .sort();
    expect(sinCondicion).toEqual([]);
    // Y al revés: ni una condición para un código que no existe (una errata),
    // ni una excepción para un texto que ya no está.
    const huerfanas = [
      ...Object.keys(CONDICIONES),
      ...Object.keys(NO_SON_ALERTAS),
    ].filter((c) => !fuentes.has(c));
    expect(huerfanas).toEqual([]);
  });
});

describe("el hecho publicado contra lo que de verdad registraron las acciones", () => {
  const KIT = "GSF01 - KIT DE ASEO HOMBRE";
  const BOTIQUIN_B = "GSF01 BOTIQUIN TIPO B";

  test("precio sin comparar por falta de unidad y por falta de banda, sobrecosto, precio sobre la referencia y una aprobación detenida", async () => {
    const workspaceId = await base.crearWorkspace("Fondo de los hechos");
    await conTransaccion(async (tx) => {
      await tx.query(
        `insert into precios_referencia
           (item_clave, nombre, unidad, n, descartadas, p25_cop, mediana_cop, p75_cop,
            fuente_dataset, fuente_nombre, desde, hasta)
         values ('kit_aseo','kit de aseo personal','unidad',40,3,8000,10000,12000,
                 'prueba-1','Fuente de prueba','2023-01-10','2026-11-27')
         on conflict do nothing`,
      );
      return { confirmar: true, valor: undefined };
    });
    const ids = await conTransaccion(async (tx) => {
      const {
        rows: [fila],
      } = await tx.query<{
        actorId: string;
        rubroId: string;
        habilitado: string;
        enRevision: string;
      }>(
        `with actor as (
           insert into actores (workspace_id,nombre,tipo,nit)
           values ($1,'Fondo de los Hechos','publico','900123455-0') returning id
         ), rubro as (
           insert into rubros (workspace_id,codigo,nombre,frente,urgencia,tope_bps,piso_bps)
           values ($1,'ALOJAMIENTO','Alojamiento temporal','Atención',2,10000,0) returning id
         ), habilitado as (
           insert into proveedores (workspace_id,nit,razon_social,fecha_constitucion,actividad_ciiu,estado,monto_maximo_cop)
           values ($1,'900123456-8','Suministros de los Hechos S.A.S.','2015-01-01','4111','precalificado',500000000) returning id
         ), en_revision as (
           insert into proveedores (workspace_id,nit,razon_social,fecha_constitucion,actividad_ciiu,estado,monto_maximo_cop)
           values ($1,'900654321-1','Abastos en Revisión S.A.S.','2015-01-01','4111','nuevo_en_revision',500000000) returning id
         )
         select actor.id as "actorId", rubro.id as "rubroId",
                habilitado.id as habilitado, en_revision.id as "enRevision"
           from actor, rubro, habilitado, en_revision`,
        [workspaceId],
      );
      return { confirmar: true, valor: fila };
    });
    const accion = (
      actionId: string,
      payload: unknown,
      rol: "ordenador" | "aprobador" | "coordinador",
    ) =>
      ejecutar({
        workspaceId,
        actionId,
        payload,
        usuario: { rol, id: rol },
        mode: "commit",
        idempotencyKey: llaveDePrueba(crypto.randomUUID()),
      });
    expect(
      (
        await accion(
          "presupuesto.comprometer",
          { actorId: ids.actorId, montoCop: "10000000", soporte: "Acta" },
          "coordinador",
        )
      ).decision,
    ).toBe("permitido");
    const asignar = (
      concepto: string,
      montoCop: string,
      unidad: string | undefined,
      proveedorId = ids.habilitado,
    ) =>
      accion(
        "asignacion.crear",
        {
          rubroId: ids.rubroId,
          actorId: ids.actorId,
          proveedorId,
          concepto,
          municipio: "La Colina",
          montoCop,
          cantidad: "1",
          ...(unidad ? { unidad } : {}),
        },
        "ordenador",
      );

    // Lo registrado, leído de la respuesta de cada acción.
    const sinUnidad = await asignar(KIT, "25000", undefined);
    const sinBanda = await asignar(BOTIQUIN_B, "25000", "Unidad");
    const sobrecosto = await asignar(KIT, "25000", "Unidad");
    const sobreReferencia = await asignar(KIT, "15000", "Unidad");
    const conRevision = await asignar(
      "Mantas térmicas",
      "50000",
      "Unidad",
      ids.enRevision,
    );
    const aprobacion = await accion(
      "asignacion.aprobar",
      {
        asignacionId: (conRevision.datos as { asignacionId: string })
          .asignacionId,
      },
      "aprobador",
    );
    const registrado = [
      sinUnidad,
      sinBanda,
      sobrecosto,
      sobreReferencia,
      conRevision,
      aprobacion,
    ].map((r) => [
      r.decision,
      r.alertas.map((a) => [a.codigo, a.datos?.motivo ?? null]),
    ]);
    expect(registrado).toEqual([
      ["revision", [["PRECIO_SIN_COMPARAR", "FALTAN_DATOS"]]],
      ["revision", [["PRECIO_SIN_COMPARAR", "SIN_BANDA"]]],
      ["bloqueado", [["SOBRECOSTO", null]]],
      ["revision", [["PRECIO_SOBRE_REFERENCIA", null]]],
      ["revision", [["PROVEEDOR_EN_REVISION", null]]],
      ["bloqueado", [["PROVEEDOR_SIN_PRECALIFICAR", null]]],
    ]);
    // La banda del kit SÍ existía cuando faltó la unidad: decir «no había
    // precio de referencia» sería falso para ese caso.
    const banda = await conLectura(
      async (tx) =>
        (
          await tx.query(
            "select 1 from precios_referencia where item_clave = 'kit_aseo' and unidad = 'unidad'",
          )
        ).rowCount,
    );
    expect(banda).toBe(1);

    // Lo publicado, en el orden en que se registró.
    const d = await leerVistaCiudadana(workspaceId, {});
    expect(d?.alertas.map((a) => [a.regla, a.hecho])).toEqual([
      [
        "PRECIO_SIN_COMPARAR",
        "Una asignación quedó en revisión: no se pudo comparar el precio con la referencia.",
      ],
      [
        "PRECIO_SIN_COMPARAR",
        "Una asignación quedó en revisión: no se pudo comparar el precio con la referencia.",
      ],
      [
        "SOBRECOSTO",
        "Se detuvo una asignación: el precio unitario superaba el umbral de sobrecosto sobre la mediana de referencia.",
      ],
      [
        "PRECIO_SOBRE_REFERENCIA",
        "Una asignación quedó en revisión: el precio unitario superaba la referencia de precios.",
      ],
      [
        "PROVEEDOR_EN_REVISION",
        "Una asignación quedó en revisión: el proveedor seguía en revisión.",
      ],
      [
        "PROVEEDOR_SIN_PRECALIFICAR",
        "Se detuvo la aprobación de una compra: el proveedor no estaba precalificado.",
      ],
    ]);
  });
});
