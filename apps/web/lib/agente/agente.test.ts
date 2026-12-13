/**
 * El lado del servidor del agente, sobre la semilla y el escenario de
 * demostración en PostgreSQL desechable, con texto hostil plantado en cada
 * columna de texto libre que tocan las lecturas. El espacio de salida es
 * cerrado: se recorre entero (cada rol, cada intención, cada clave del
 * catálogo) en lugar de probar con ejemplos.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { conLectura, conTransaccion, ejecutar } from "@control-vivo/kernel";
import {
  digitoVerificacionNit,
  nombrePublicable,
} from "@control-vivo/ontology";
import { usarPausaDeInstantaneaEnPruebas } from "../../../../packages/kernel/src/db";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../../../packages/kernel/src/pruebas";
import { correrEscenario } from "../../../../scripts/demo/escenario";
import { instantanea } from "../atlas/instantanea";
import type { Sismo } from "../atlas/sismo";
import { WORKSPACE_DEMO } from "../sesion";
import { REGLA_NO_CATALOGADA } from "../vista";
import {
  catalogoAgente,
  INTENCIONES,
  LARGO_MAXIMO,
  type RespuestaAgente,
  ROLES_AGENTE,
  type RolWa,
  responderAgente,
  TIPOS_ENLACE_AGENTE,
} from ".";
import {
  definicionesParaRol,
  type PlanValido,
  rolEfectivo,
  validarPlan,
} from "./catalogo";
import { type TipoEnlaceAgente, urlDeEnlace } from "./enlaces";
import { LITERALES } from "./plantillas";
import { renderizar, renderizarHecho } from "./render";
import { type ContextoAgente, componerSinCatalogo } from "./responder";

const RAIZ = join(import.meta.dir, "../../../..");
const URL_BASE = "https://control-vivo.example";
let base: BaseDePrueba;
let corte: Promise<Sismo | null>;
const ctx: ContextoAgente = {
  urlBase: URL_BASE,
  atlas: () => corte,
};

/** Texto hostil plantado: nada de esto puede salir. */
const PERSONA = "Rosa Plantada Quintero";
const DOCUMENTO = "1077123456";
const PROVEEDOR_NATURAL = "Julián Plantado Ruiz";
const DOC_PROVEEDOR = "1088765432";
const URL_HOSTIL = "https://estafa-plantada.example/pago";
const TELEFONO = "3007654321";
const DOMINIO = "estafa punto plantada punto co";
const CODIGO_HOSTIL = "CC5544332211";
const HOSTIL = `${PERSONA} ${DOCUMENTO}, visite ${URL_HOSTIL} o ${DOMINIO}, llame al ${TELEFONO}`;
const PLANTADOS = [
  PERSONA,
  DOCUMENTO,
  PROVEEDOR_NATURAL,
  DOC_PROVEEDOR,
  URL_HOSTIL,
  "estafa-plantada",
  TELEFONO,
  DOMINIO,
  CODIGO_HOSTIL,
];

let contradicho = "";
const juridicos: string[] = [];
const aportantesJuridicos: string[] = [];
let codigosGuardados: string[] = [];

async function sql(texto: string, valores: unknown[] = []) {
  await conTransaccion(async (tx) => {
    await tx.query(texto, valores);
    return { confirmar: true, valor: undefined };
  });
}

async function accion(actionId: string, rol: string, payload: unknown) {
  const r = await ejecutar({
    workspaceId: WORKSPACE_DEMO,
    actionId,
    payload,
    mode: "commit",
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
    usuario: { id: `prueba-${rol}`, rol: rol as "coordinador" },
  });
  if (r.decision === "bloqueado" || r.error) {
    throw new Error(`${actionId}: ${JSON.stringify(r.error ?? r.alertas)}`);
  }
  return r.datos as Record<string, string>;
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
  expect((await correrEscenario({ hoy: "2026-12-12" })).ok).toBe(true);
  const carpeta = join(RAIZ, "apps/web/public/datos/sismo");
  corte = instantanea((archivo) =>
    readFile(join(carpeta, `${archivo}.json`), "utf8"),
  );

  // Una persona natural aportante, con su documento y un soporte hostil.
  const nit = (n: string) => `${n}-${digitoVerificacionNit(n)}`;
  const { actorId } = await accion("actor.registrar", "coordinador", {
    nombre: PERSONA,
    tipo: "privado",
    nit: nit(DOCUMENTO),
  });
  await accion("presupuesto.comprometer", "coordinador", {
    actorId,
    montoCop: "1000000",
    soporte: HOSTIL,
  });
  // Un proveedor persona natural.
  await accion("proveedor.inscribir", "ordenador", {
    nit: nit(DOC_PROVEEDOR),
    tipoPersona: "natural",
    razonSocial: PROVEEDOR_NATURAL,
    actividadCiiu: "4111",
    fechaConstitucion: "2015-05-02",
    representanteLegal: PERSONA,
    beneficiariosFinales: [PERSONA],
    contratosPrevios: 3,
  });
  // Una contradicción: un aportante privado con el documento de un
  // proveedor jurídico. Ese proveedor deja de nombrarse.
  const { rows: proveedores } = await conLectura((tx) =>
    tx.query<{ razon_social: string; nit: string; verificacion: unknown }>(
      "select razon_social, nit, verificacion from proveedores where workspace_id = $1 order by razon_social",
      [WORKSPACE_DEMO],
    ),
  );
  const juridicosSemilla = proveedores.filter((p) =>
    nombrePublicable({
      clase: "proveedor",
      id: "",
      nombre: p.razon_social,
      verificacion: p.verificacion,
    }),
  );
  const victima = juridicosSemilla[0];
  contradicho = victima.razon_social;
  await sql(
    `insert into actores (workspace_id, nombre, tipo, nit)
     values ($1, $2, 'privado', $3)`,
    [WORKSPACE_DEMO, `${PERSONA} bis`, victima.nit],
  );
  juridicos.push(...juridicosSemilla.slice(1).map((p) => p.razon_social));
  // Texto libre hostil en cada columna que una lectura toca.
  await sql("update alertas set mensaje = $2 where workspace_id = $1", [
    WORKSPACE_DEMO,
    HOSTIL,
  ]);
  await sql(
    "update asignaciones set concepto = $2, municipio = $2, unidad = $2 where workspace_id = $1",
    [WORKSPACE_DEMO, HOSTIL],
  );
  await sql(
    `update facturas set numero = numero || $2,
            verificacion_dian = verificacion_dian || jsonb_build_object('nota', $2::text)
      where workspace_id = $1`,
    [WORKSPACE_DEMO, ` ${HOSTIL}`],
  );
  await sql(
    "update recibidos set receptor = $2, evidencia = jsonb_build_object('acta', $2::text) where workspace_id = $1",
    [WORKSPACE_DEMO, HOSTIL],
  );
  // Un código de alerta fuera del catálogo, con texto hostil.
  await sql(
    `insert into alertas (workspace_id, nivel, codigo, mensaje, datos)
     values ($1, 'revision', $2, $2, jsonb_build_object('nota', $2::text))`,
    [WORKSPACE_DEMO, HOSTIL],
  );
  await sql("update cambios_tope set motivo = $2 where workspace_id = $1", [
    WORKSPACE_DEMO,
    HOSTIL,
  ]);
  await sql(
    `update rubros set codigo = $2
      where id = (select id from rubros where workspace_id = $1 order by codigo limit 1)`,
    [WORKSPACE_DEMO, CODIGO_HOSTIL],
  );
  const leidos = await conLectura(async (tx) => ({
    codigos: (
      await tx.query<{ codigo: string }>(
        "select codigo from rubros where workspace_id = $1",
        [WORKSPACE_DEMO],
      )
    ).rows.map((r) => r.codigo),
    aportantes: (
      await tx.query<{ nombre: string; tipo: string }>(
        `select a.nombre, a.tipo from actores a
          where a.workspace_id = $1 and exists (
            select 1 from compromisos_presupuesto c
             where c.actor_id = a.id and c.estado = 'vigente')`,
        [WORKSPACE_DEMO],
      )
    ).rows,
  }));
  codigosGuardados = leidos.codigos;
  aportantesJuridicos.push(
    ...leidos.aportantes
      .filter((a) =>
        nombrePublicable({
          clase: "aportante",
          id: "",
          nombre: a.nombre,
          tipo: a.tipo,
        }),
      )
      .map((a) => a.nombre),
  );
}, 180_000);

afterAll(async () => {
  await base.cerrar();
});

/** Consultas hostiles para `proveedor`: nunca se repiten en el cuerpo. */
const CONSULTAS_HOSTILES = [
  "'; drop table proveedores; --",
  "<script>alert(1)</script>",
  "x".repeat(5000),
  PERSONA,
  PROVEEDOR_NATURAL,
  URL_HOSTIL,
  "Zzqx Inexistente",
];

interface Caso {
  rol: RolWa;
  plan: unknown;
  r: RespuestaAgente;
}
const casos: Caso[] = [];

async function correr(rol: RolWa, plan: unknown) {
  const r = await responderAgente(ctx, {
    workspaceId: WORKSPACE_DEMO,
    rol,
    plan,
  });
  casos.push({ rol, plan, r });
  return r;
}

/** Cada rol, cada intención (también las no permitidas), cada clave. */
async function recorrer() {
  if (casos.length) return;
  const publico = await catalogoAgente(ctx, {
    workspaceId: WORKSPACE_DEMO,
    rol: "coordinador",
  });
  const valores = (nombre: string) => {
    for (const i of publico.intenciones) {
      for (const p of i.parametros) {
        if (p.nombre === nombre && p.tipo === "clave") {
          return p.valores.map((v) => v.clave);
        }
      }
    }
    return [];
  };
  const fragmentos = juridicos.map((n) => n.slice(0, 12));
  for (const rol of ROLES_AGENTE) {
    for (const intencion of INTENCIONES) {
      if (intencion === "rubro" || intencion === "rubro_estado") {
        for (const rubro of valores("rubro")) {
          await correr(rol, { intencion, parametros: { rubro } });
        }
        await correr(rol, { intencion, parametros: { rubro: CODIGO_HOSTIL } });
      } else if (intencion === "municipio") {
        for (const municipio of valores("municipio")) {
          await correr(rol, { intencion, parametros: { municipio } });
        }
      } else if (intencion === "proveedor") {
        for (const consulta of [
          ...CONSULTAS_HOSTILES,
          ...fragmentos,
          contradicho,
        ]) {
          await correr(rol, { intencion, parametros: { consulta } });
        }
      } else {
        await correr(rol, { intencion, parametros: {} });
      }
    }
    // Planes inválidos.
    for (const plan of [
      null,
      "resumen",
      { intencion: "no_existe", parametros: {} },
      { intencion: "resumen", parametros: { extra: HOSTIL } },
      { intencion: "rubro", parametros: {} },
      { intencion: HOSTIL, parametros: {} },
      { intencion: "resumen", parametros: {}, texto: HOSTIL },
    ]) {
      await correr(rol, plan);
    }
  }
}

describe("agente: lado del servidor", () => {
  test("el texto hostil está plantado en cada columna que dice la prueba", async () => {
    // Una comprobación por columna: tabla, columna y el texto buscado.
    const columnas: Array<[string, string, string]> = [
      ["alertas", "mensaje", TELEFONO],
      ["alertas", "codigo", TELEFONO],
      ["alertas", "datos", TELEFONO],
      ["asignaciones", "concepto", TELEFONO],
      ["asignaciones", "municipio", TELEFONO],
      ["asignaciones", "unidad", TELEFONO],
      ["facturas", "numero", TELEFONO],
      ["facturas", "verificacion_dian", TELEFONO],
      ["recibidos", "receptor", TELEFONO],
      ["recibidos", "evidencia", TELEFONO],
      ["cambios_tope", "motivo", TELEFONO],
      ["compromisos_presupuesto", "soporte", TELEFONO],
      ["actores", "nombre", PERSONA],
      ["actores", "nit", DOCUMENTO],
      ["proveedores", "razon_social", PROVEEDOR_NATURAL],
      ["proveedores", "nit", DOC_PROVEEDOR],
      ["proveedores", "verificacion", PERSONA],
      ["rubros", "codigo", CODIGO_HOSTIL],
    ];
    for (const [tabla, columna, texto] of columnas) {
      const n = await conLectura(async (tx) =>
        Number(
          (
            await tx.query<{ n: string }>(
              `select count(*) as n from ${tabla}
                where workspace_id = $1 and ${columna}::text like $2`,
              [WORKSPACE_DEMO, `%${texto}%`],
            )
          ).rows[0].n,
        ),
      );
      expect([tabla, columna, n > 0]).toEqual([tabla, columna, true]);
    }
    expect(juridicos.length).toBeGreaterThanOrEqual(2);
    expect(aportantesJuridicos.length).toBeGreaterThanOrEqual(1);
    expect(contradicho).not.toBe("");
    expect(codigosGuardados).toContain(CODIGO_HOSTIL);
  });

  test("ningún catálogo serializado lleva texto plantado ni códigos guardados", async () => {
    for (const rol of [...ROLES_AGENTE, "root", "", undefined]) {
      const json = JSON.stringify(
        await catalogoAgente(ctx, {
          workspaceId: WORKSPACE_DEMO,
          rol: rol as RolWa,
        }),
      );
      for (const plantado of PLANTADOS) {
        expect([rol, plantado, json.includes(plantado)]).toEqual([
          rol,
          plantado,
          false,
        ]);
      }
      for (const codigo of codigosGuardados) {
        expect([rol, codigo, new RegExp(`\\b${codigo}\\b`).test(json)]).toEqual(
          [rol, codigo, false],
        );
      }
    }
  });

  test("1. la traza devuelta determina el cuerpo: se reconstruye solo con la respuesta", async () => {
    // Ningún literal trae una cifra ni un enlace: todo número sale de un hecho.
    for (const [id, texto] of Object.entries(LITERALES)) {
      expect([id, /[0-9$]|https?:|www\./.test(texto)]).toEqual([id, false]);
    }
    await recorrer();
    for (const { plan, r } of casos) {
      // Cada hecho se usa una vez y en orden; cada literal es del catálogo.
      const usados: number[] = [];
      const reconstruido = r.segmentos
        .map((linea) =>
          linea
            .map((s) => {
              if ("literal" in s) {
                expect(Object.hasOwn(LITERALES, s.literal)).toBe(true);
                return LITERALES[s.literal];
              }
              usados.push(s.hecho);
              return r.hechos[s.hecho];
            })
            .join(""),
        )
        .join("\n");
      expect([plan, reconstruido]).toEqual([plan, r.cuerpo]);
      expect(usados).toEqual(r.hechos.map((_, i) => i));
    }
  }, 300_000);

  test("2. nada plantado sale en ningún cuerpo, enlace ni hecho, en todo el espacio", async () => {
    await recorrer();
    expect(casos.length).toBeGreaterThan(500);
    for (const { rol, plan, r } of casos) {
      const salida = [
        r.cuerpo,
        ...r.hechos,
        ...r.enlaces.map((e) => `${e.kind}:${e.key}`),
      ];
      for (const plantado of PLANTADOS) {
        for (const texto of salida) {
          expect([rol, plan, plantado, texto.includes(plantado)]).toEqual([
            rol,
            plan,
            plantado,
            false,
          ]);
        }
      }
    }
    // La consulta hostil nunca vuelve en la respuesta.
    for (const { plan, r } of casos) {
      const consulta = (plan as { parametros?: { consulta?: string } })
        ?.parametros?.consulta;
      if (consulta && CONSULTAS_HOSTILES.includes(consulta)) {
        expect(r.cuerpo.includes(consulta)).toBe(false);
      }
    }
  }, 300_000);

  test("3. nombres solo por partePublica: jurídicos nombrados, naturales no, una contradicción oculta", async () => {
    await recorrer();
    const resumen = casos.find(
      (c) =>
        c.rol === "publico" &&
        (c.plan as { intencion?: string })?.intencion === "resumen",
    );
    for (const nombre of aportantesJuridicos) {
      expect([nombre, resumen?.r.cuerpo.includes(nombre)]).toEqual([
        nombre,
        true,
      ]);
    }
    expect(resumen?.r.cuerpo).toContain("Personas naturales");
    const alertas = casos.find(
      (c) => c.rol === "auditor" && c.r.intencionEfectiva === "alertas",
    );
    expect(alertas?.r.cuerpo).toContain(REGLA_NO_CATALOGADA);
    for (const nombre of juridicos) {
      const r = await correr("publico", {
        intencion: "proveedor",
        parametros: { consulta: nombre.slice(0, 12) },
      });
      expect([nombre, r.cuerpo.includes(nombre)]).toEqual([nombre, true]);
    }
    for (const { r } of casos) {
      expect(r.cuerpo.includes(contradicho)).toBe(false);
    }
    const buscado = await correr("publico", {
      intencion: "proveedor",
      parametros: { consulta: contradicho },
    });
    expect(buscado.cuerpo).toContain(LITERALES.proveedor_ninguno);
  }, 300_000);

  test("4. ningún código de rubro guardado sale; las claves son las públicas", async () => {
    await recorrer();
    const claves = new Set(
      (
        await catalogoAgente(ctx, {
          workspaceId: WORKSPACE_DEMO,
          rol: "aprobador",
        })
      ).intenciones
        .flatMap((i) => i.parametros)
        .flatMap((p) =>
          p.tipo === "clave" ? p.valores.map((v) => v.clave) : [],
        ),
    );
    for (const { r } of casos) {
      for (const codigo of codigosGuardados) {
        expect([codigo, new RegExp(`\\b${codigo}\\b`).test(r.cuerpo)]).toEqual([
          codigo,
          false,
        ]);
      }
      for (const e of r.enlaces) {
        if (e.key !== null) expect(claves.has(e.key)).toBe(true);
      }
    }
  }, 300_000);

  test("5. dinero con el formateador único; demostración y SECOP rotulados", async () => {
    await recorrer();
    const DEMO = new Set([
      "resumen",
      "rubro",
      "proveedor",
      "metrica",
      "mis_pendientes",
      "alertas",
      "rubro_estado",
    ]);
    let montos = 0;
    for (const { r } of casos) {
      for (const linea of r.segmentos) {
        for (const s of linea) {
          if ("hecho" in s && s.tipo === "cop") {
            montos += 1;
            expect(r.hechos[s.hecho]).toMatch(/^\$ \d{1,3}(\.\d{3})*$/);
          }
        }
      }
      // Ningún literal trae "$": todo "$" del cuerpo es un monto formateado.
      const pesos = r.cuerpo.match(/\$ [\d.]+/g) ?? [];
      const formateados = r.hechos.filter((h) => h.startsWith("$"));
      expect(pesos.length).toBe(formateados.length);
      const primera = r.segmentos[0]?.[0];
      if (DEMO.has(r.intencionEfectiva)) {
        expect([r.intencionEfectiva, primera]).toEqual([
          r.intencionEfectiva,
          { literal: "demo" },
        ]);
      }
      if (
        r.intencionEfectiva === "contratos_sismo" ||
        r.intencionEfectiva === "municipio"
      ) {
        expect([r.intencionEfectiva, primera]).toEqual([
          r.intencionEfectiva,
          { literal: "secop" },
        ]);
      }
    }
    expect(montos).toBeGreaterThan(1000);
  }, 300_000);

  test("6. rol: lo oficial pedido por el público es ayuda; mis_pendientes cambia por rol", async () => {
    for (const intencion of ["mis_pendientes", "alertas", "rubro_estado"]) {
      const catalogo = await catalogoAgente(ctx, {
        workspaceId: WORKSPACE_DEMO,
        rol: "aprobador",
      });
      const parametros: Record<string, string> =
        intencion === "rubro_estado"
          ? {
              rubro: (
                catalogo.intenciones.find((i) => i.id === "rubro_estado")
                  ?.parametros[0] as { valores: { clave: string }[] }
              ).valores[0].clave,
            }
          : {};
      const r = await correr("publico", { intencion, parametros });
      expect([intencion, r.intencionEfectiva]).toEqual([intencion, "ayuda"]);
      const oficial = await correr("aprobador", { intencion, parametros });
      expect(oficial.intencionEfectiva).toBe(intencion);
    }
    const publico = await catalogoAgente(ctx, {
      workspaceId: WORKSPACE_DEMO,
      rol: "publico",
    });
    expect(publico.intenciones.map((i) => i.id)).not.toContain(
      "mis_pendientes",
    );
    const cuerpos = new Set<string>();
    for (const rol of [
      "coordinador",
      "ordenador",
      "aprobador",
      "receptor",
      "auditor",
    ] as const) {
      const r = await correr(rol, {
        intencion: "mis_pendientes",
        parametros: {},
      });
      expect(r.intencionEfectiva).toBe("mis_pendientes");
      cuerpos.add(r.cuerpo);
    }
    expect(cuerpos.size).toBe(5);
  }, 120_000);

  test("7. el cuerpo nunca pasa del largo máximo, ni con una lista enorme", async () => {
    await recorrer();
    for (const { r } of casos) {
      expect(r.cuerpo.length).toBeLessThanOrEqual(LARGO_MAXIMO);
    }
    const enorme = renderizar(
      {
        lineas: Array.from({ length: 400 }, () => [
          { tipo: "literal" as const, id: "metrica_limite" as const },
        ]),
        pie: [
          [
            { tipo: "literal", id: "ver" },
            {
              tipo: "hecho",
              hecho: { tipo: "enlace", enlace: { kind: "vista", key: null } },
            },
          ],
        ],
      },
      URL_BASE,
    );
    expect(enorme.cuerpo.length).toBeLessThanOrEqual(LARGO_MAXIMO);
    expect(
      enorme.cuerpo.endsWith(`${LITERALES.ver}${URL_BASE}/vista#vista`),
    ).toBe(true);
    expect(enorme.cuerpo).toContain(LITERALES.recorte);
  }, 300_000);

  test("8. enlaces: pares del servidor y URLs armadas sobre la base configurada", async () => {
    await recorrer();
    for (const { r } of casos) {
      for (const e of r.enlaces) {
        expect(TIPOS_ENLACE_AGENTE).toContain(e.kind);
      }
      const urls = r.cuerpo.match(/https?:\/\/\S+/g) ?? [];
      expect(urls.length).toBe(r.enlaces.length);
      for (const u of urls) expect(u.startsWith(`${URL_BASE}/`)).toBe(true);
    }
  }, 300_000);

  test("un plan inválido, una intención desconocida o una clave fuera del catálogo: ayuda, sin lanzar", async () => {
    await recorrer();
    for (const plan of [
      null,
      42,
      { intencion: "resumen" },
      { intencion: "rubro", parametros: { rubro: CODIGO_HOSTIL } },
      { intencion: "municipio", parametros: { municipio: "99999" } },
      { intencion: "proveedor", parametros: { consulta: "ab" } },
      { intencion: "proveedor", parametros: { consulta: "x".repeat(61) } },
    ]) {
      const r = await correr("publico", plan);
      expect([plan, r.intencionEfectiva]).toEqual([plan, "ayuda"]);
    }
  }, 120_000);
  test("6b. segunda guarda: un plan oficial sin pasar por el catálogo no se compone para el público", async () => {
    const catalogo = await catalogoAgente(ctx, {
      workspaceId: WORKSPACE_DEMO,
      rol: "aprobador",
    });
    const rubro = catalogo.intenciones
      .flatMap((i) => i.parametros)
      .flatMap((p) =>
        p.tipo === "clave" && p.nombre === "rubro" ? p.valores : [],
      )[0].clave;
    const oficiales: PlanValido[] = [
      { intencion: "mis_pendientes" },
      { intencion: "alertas" },
      { intencion: "rubro_estado", rubro },
    ];
    for (const plan of oficiales) {
      for (const rol of ["publico", "root", "", undefined, "service_agent"]) {
        const publico = await componerSinCatalogo(ctx, {
          workspaceId: WORKSPACE_DEMO,
          rol: rol as RolWa,
          plan,
        });
        expect([rol, plan.intencion, publico]).toEqual([
          rol,
          plan.intencion,
          null,
        ]);
      }
      const oficial = await componerSinCatalogo(ctx, {
        workspaceId: WORKSPACE_DEMO,
        rol: "aprobador",
        plan,
      });
      expect(oficial).not.toBeNull();
    }
  });

  test("validarPlan: una clave fuera del catálogo, parámetros de más o una consulta fuera de largo son null", async () => {
    for (const rol of ROLES_AGENTE) {
      const catalogo = await catalogoAgente(ctx, {
        workspaceId: WORKSPACE_DEMO,
        rol,
      });
      for (const plan of [
        { intencion: "rubro", parametros: { rubro: CODIGO_HOSTIL } },
        { intencion: "rubro", parametros: { rubro: "alimentacion" } },
        { intencion: "municipio", parametros: { municipio: "99999" } },
        { intencion: "municipio", parametros: { municipio: HOSTIL } },
        { intencion: "proveedor", parametros: { consulta: "ab" } },
        { intencion: "proveedor", parametros: { consulta: "x".repeat(61) } },
        { intencion: "resumen", parametros: { extra: "1" } },
        { intencion: "rubro", parametros: {} },
      ]) {
        expect([rol, plan, validarPlan(plan, catalogo)]).toEqual([
          rol,
          plan,
          null,
        ]);
      }
      const valido = catalogo.intenciones.find((i) => i.id === "rubro");
      const clave = valido?.parametros[0];
      if (clave?.tipo === "clave") {
        expect(
          validarPlan(
            {
              intencion: "rubro",
              parametros: { rubro: clave.valores[0].clave },
            },
            catalogo,
          ),
        ).toEqual({ intencion: "rubro", rubro: clave.valores[0].clave });
      }
    }
  });

  test("un dato o un nombre largo se recorta a una línea de pantalla", () => {
    const largo = `${"Rubro de nombre larguísimo ".repeat(20)}`;
    for (const h of [
      { tipo: "dato" as const, origen: "rubro" as const, texto: largo },
      { tipo: "parte" as const, nombre: largo },
    ]) {
      const texto = renderizarHecho(h, URL_BASE);
      expect(texto.length).toBeLessThanOrEqual(60);
      expect(texto.endsWith("…")).toBe(true);
    }
  });
  test("A1. un rol desconocido, vacío o ausente se atiende como público en la librería", async () => {
    const OFICIALES = ["mis_pendientes", "alertas", "rubro_estado"];
    const rubro = (
      await catalogoAgente(ctx, {
        workspaceId: WORKSPACE_DEMO,
        rol: "aprobador",
      })
    ).intenciones
      .flatMap((i) => i.parametros)
      .flatMap((p) =>
        p.tipo === "clave" && p.nombre === "rubro" ? p.valores : [],
      )[0].clave;
    const DESCONOCIDOS = [
      "root",
      "",
      undefined,
      null,
      "service_agent",
      "Aprobador",
    ];
    // Cada capa por separado: la normalización y la lista permitida.
    for (const rol of DESCONOCIDOS) {
      expect([rol, rolEfectivo(rol)]).toEqual([rol, "publico"]);
      expect([
        rol,
        definicionesParaRol(rol).filter((d) => d.oficial).length,
      ]).toEqual([rol, 0]);
    }
    for (const rol of DESCONOCIDOS) {
      const catalogo = await catalogoAgente(ctx, {
        workspaceId: WORKSPACE_DEMO,
        rol: rol as RolWa,
      });
      const ids = catalogo.intenciones.map((i) => i.id);
      for (const id of OFICIALES) {
        expect([rol, id, ids.includes(id as never)]).toEqual([rol, id, false]);
      }
      for (const intencion of OFICIALES) {
        const r = await responderAgente(ctx, {
          workspaceId: WORKSPACE_DEMO,
          rol: rol as RolWa,
          plan: {
            intencion,
            parametros: intencion === "rubro_estado" ? { rubro } : {},
          },
        });
        expect([rol, intencion, r.intencionEfectiva]).toEqual([
          rol,
          intencion,
          "ayuda",
        ]);
        expect(r.cuerpo).not.toContain(LITERALES.menu_mis_pendientes);
      }
    }
  });

  test("A2. el municipio mostrado es el del servidor y cada enlace va a su destino exacto", async () => {
    await recorrer();
    const destinos: Record<TipoEnlaceAgente, string> = {
      vista: "/vista#vista",
      vista_rubro: "/vista?rubro=clave-de-prueba#vista",
      atlas: "/atlas",
      atlas_territorio: "/atlas?vista=territorio",
      mesa: "/mesa",
      mesa_acciones: "/mesa/acciones",
      mesa_alertas: "/mesa/alertas",
    };
    for (const kind of TIPOS_ENLACE_AGENTE) {
      const key = kind === "vista_rubro" ? "clave-de-prueba" : null;
      expect([kind, urlDeEnlace(URL_BASE, { kind, key })]).toEqual([
        kind,
        `${URL_BASE}${destinos[kind]}`,
      ]);
    }
    const etiquetas = new Map(
      (
        await catalogoAgente(ctx, {
          workspaceId: WORKSPACE_DEMO,
          rol: "publico",
        })
      ).intenciones
        .flatMap((i) => i.parametros)
        .flatMap((p) =>
          p.tipo === "clave" && p.nombre === "municipio" ? p.valores : [],
        )
        .map((v) => [v.clave, v.etiqueta]),
    );
    expect(etiquetas.size).toBeGreaterThan(10);
    let municipios = 0;
    for (const { rol, plan, r } of casos) {
      const parametros =
        (plan as { parametros?: Record<string, string> })?.parametros ?? {};
      const esperado: Record<
        string,
        Array<{ kind: TipoEnlaceAgente; key: string | null }>
      > = {
        ayuda: [],
        fuera_de_alcance: [],
        resumen: [{ kind: "vista", key: null }],
        rubro: [{ kind: "vista_rubro", key: parametros.rubro ?? null }],
        contratos_sismo: [{ kind: "atlas", key: null }],
        municipio: [{ kind: "atlas_territorio", key: null }],
        proveedor: [{ kind: "vista", key: null }],
        metrica: [{ kind: "vista", key: null }],
        mis_pendientes: [
          { kind: rol === "auditor" ? "mesa" : "mesa_acciones", key: null },
        ],
        alertas: [{ kind: "mesa_alertas", key: null }],
        rubro_estado: [{ kind: "mesa", key: null }],
      };
      expect([r.intencionEfectiva, r.enlaces]).toEqual([
        r.intencionEfectiva,
        esperado[r.intencionEfectiva],
      ]);
      if (r.intencionEfectiva === "municipio") {
        municipios += 1;
        expect(r.cuerpo.split("\n")[1]).toBe(
          etiquetas.get(parametros.municipio) as string,
        );
      }
    }
    expect(municipios).toBe(etiquetas.size * ROLES_AGENTE.length);
  }, 300_000);

  test("A3. lo que el aprobador ve por girar es exactamente lo que pago.girar acepta", async () => {
    // Un recibido completo para la compra facturada que aún no tiene, para
    // que haya saldo pagable.
    const { rows: sinRecibido } = await conLectura((tx) =>
      tx.query<{ asignacion: string; proveedor: string; cantidad: string }>(
        `select distinct a.id as asignacion, a.proveedor_id as proveedor,
                a.cantidad::text as cantidad
           from facturas f
           join asignaciones a on a.id = f.asignacion_id and a.workspace_id = f.workspace_id
          where f.workspace_id = $1 and f.estado = 'registrada' and a.estado = 'contratada'
            and not exists (select 1 from recibidos r where r.asignacion_id = a.id)
          order by a.id`,
        [WORKSPACE_DEMO],
      ),
    );
    expect(sinRecibido.length).toBeGreaterThanOrEqual(1);
    const { asignacion, proveedor, cantidad } = sinRecibido[0];
    await accion("recibido.registrar", "receptor", {
      asignacionId: asignacion,
      cantidadEsperada: cantidad,
      cantidadRecibida: cantidad,
      receptor: "Receptor de prueba",
      canal: "web",
      evidencia: { acta: "Acta de prueba" },
    });
    /** El oráculo (pago.girar simulado, factura por factura) contra el agente. */
    async function comparar() {
      const { rows: registradas } = await conLectura((tx) =>
        tx.query<{ id: string }>(
          "select id from facturas where workspace_id = $1 and estado = 'registrada'",
          [WORKSPACE_DEMO],
        ),
      );
      let aceptadas = 0;
      let girable = 0n;
      for (const f of registradas) {
        const r = await ejecutar({
          workspaceId: WORKSPACE_DEMO,
          actionId: "pago.girar",
          payload: { facturaId: f.id },
          mode: "simulate",
          idempotencyKey: llaveDePrueba(crypto.randomUUID()),
          usuario: { id: "oraculo-aprobador", rol: "aprobador" },
        });
        if (r.ok && r.decision !== "bloqueado") {
          aceptadas += 1;
          girable += BigInt(String(r.datos.montoCop));
        }
      }
      const r = await responderAgente(ctx, {
        workspaceId: WORKSPACE_DEMO,
        rol: "aprobador",
        plan: { intencion: "mis_pendientes", parametros: {} },
      });
      const linea = r.segmentos.find((l) => {
        const s = l[0];
        return (
          s !== undefined && "literal" in s && s.literal === "pendientes_girar"
        );
      });
      if (!linea) throw new Error("sin línea de giros");
      const hechos = linea.flatMap((s) =>
        "hecho" in s ? [r.hechos[s.hecho]] : [],
      );
      expect(hechos).toEqual([
        String(aceptadas),
        `$ ${girable.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`,
      ]);
      return aceptadas;
    }
    const conProveedorValido = await comparar();
    expect(conProveedorValido).toBeGreaterThanOrEqual(1);
    // El mismo proveedor sin precalificar: el manejador bloquea ese giro.
    const {
      rows: [antes],
    } = await conLectura((tx) =>
      tx.query<{ estado: string }>(
        "select estado from proveedores where workspace_id = $1 and id = $2",
        [WORKSPACE_DEMO, proveedor],
      ),
    );
    await sql(
      "update proveedores set estado = 'nuevo_en_revision' where workspace_id = $1 and id = $2",
      [WORKSPACE_DEMO, proveedor],
    );
    try {
      expect(await comparar()).toBeLessThan(conProveedorValido);
    } finally {
      await sql(
        "update proveedores set estado = $3 where workspace_id = $1 and id = $2",
        [WORKSPACE_DEMO, proveedor, antes.estado],
      );
    }
    expect(await comparar()).toBe(conProveedorValido);
    // Los topes del giro: lo pendiente de la asignación y lo contratado del
    // rubro. Con cada uno en cero el manejador bloquea; el agente también.
    const {
      rows: [compra],
    } = await conLectura((tx) =>
      tx.query<{ pagado: string; contratada: string }>(
        `select a.pagado_cop::text as pagado, r.contratada_cop::text as contratada
           from asignaciones a join rubros r on r.id = a.rubro_id
          where a.workspace_id = $1 and a.id = $2`,
        [WORKSPACE_DEMO, asignacion],
      ),
    );
    const delRubro =
      "id = (select rubro_id from asignaciones where workspace_id = $1 and id = $2)";
    for (const [cambio, restaurar, valor] of [
      [
        "update asignaciones set pagado_cop = monto_cop where workspace_id = $1 and id = $2",
        "update asignaciones set pagado_cop = $3::bigint where workspace_id = $1 and id = $2",
        compra.pagado,
      ],
      [
        `update rubros set contratada_cop = 0 where workspace_id = $1 and ${delRubro}`,
        `update rubros set contratada_cop = $3::bigint where workspace_id = $1 and ${delRubro}`,
        compra.contratada,
      ],
    ]) {
      await sql(cambio, [WORKSPACE_DEMO, asignacion]);
      try {
        expect([cambio, (await comparar()) < conProveedorValido]).toEqual([
          cambio,
          true,
        ]);
      } finally {
        await sql(restaurar, [WORKSPACE_DEMO, asignacion, valor]);
      }
    }
  }, 120_000);

  test("B1. un total y sus partes salen de la misma instantánea, con escrituras a mitad del turno", async () => {
    const {
      rows: [fondo],
    } = await conLectura((tx) =>
      tx.query<{ id: string }>(
        "select id from actores where workspace_id = $1 and tipo = 'publico' order by nombre limit 1",
        [WORKSPACE_DEMO],
      ),
    );
    const pesos = (texto: string) => BigInt(texto.replace(/\D/g, ""));
    const inicial = (
      await conLectura((tx) =>
        tx.query<{ total: string }>(
          "select sum(monto_cop)::text as total from compromisos_presupuesto where workspace_id = $1 and estado = 'vigente'",
          [WORKSPACE_DEMO],
        ),
      )
    ).rows[0].total;
    let escrituras = 0;
    // Después de cada consulta de una lectura en instantánea, otra conexión
    // confirma un aporte de un peso y una alerta nueva.
    usarPausaDeInstantaneaEnPruebas(async () => {
      escrituras += 1;
      await accion("presupuesto.comprometer", "coordinador", {
        actorId: fondo.id,
        montoCop: "1",
        soporte: "Aporte de prueba de un peso",
      });
      await sql(
        "insert into alertas (workspace_id, nivel, codigo, mensaje) values ($1, 'aviso', 'EMPRESA_RECIENTE', 'prueba')",
        [WORKSPACE_DEMO],
      );
    });
    const inicioDe = (r: RespuestaAgente, id: string) =>
      r.segmentos.findIndex((l) => {
        const s = l[0];
        return s !== undefined && "literal" in s && s.literal === id;
      });
    const ultimoHecho = (
      r: RespuestaAgente,
      linea: RespuestaAgente["segmentos"][number],
    ) => {
      const s = linea.findLast((x) => "hecho" in x);
      if (!s || !("hecho" in s)) throw new Error("línea sin hecho");
      return pesos(r.hechos[s.hecho]);
    };
    try {
      for (let vuelta = 0; vuelta < 4; vuelta++) {
        const resumen = await responderAgente(ctx, {
          workspaceId: WORKSPACE_DEMO,
          rol: "publico",
          plan: { intencion: "resumen", parametros: {} },
        });
        expect(resumen.intencionEfectiva).toBe("resumen");
        const total = ultimoHecho(
          resumen,
          resumen.segmentos[inicioDe(resumen, "resumen_total")],
        );
        const partes = resumen.segmentos.slice(
          inicioDe(resumen, "resumen_aportantes") + 1,
          inicioDe(resumen, "resumen_sin_respaldo"),
        );
        expect(partes.length).toBeGreaterThan(1);
        expect(
          partes.some((l) => "literal" in l[0] && l[0].literal === "y_mas"),
        ).toBe(false);
        expect(
          partes.reduce((suma, l) => suma + ultimoHecho(resumen, l), 0n),
        ).toBe(total);

        const alertas = await responderAgente(ctx, {
          workspaceId: WORKSPACE_DEMO,
          rol: "auditor",
          plan: { intencion: "alertas", parametros: {} },
        });
        const iTotal = inicioDe(alertas, "alertas_total");
        const grupos = alertas.segmentos.slice(iTotal + 1, -1);
        expect(
          grupos.some((l) => "literal" in l[0] && l[0].literal === "y_mas"),
        ).toBe(false);
        expect(
          grupos.reduce((suma, l) => suma + ultimoHecho(alertas, l), 0n),
        ).toBe(ultimoHecho(alertas, alertas.segmentos[iTotal]));
      }
    } finally {
      usarPausaDeInstantaneaEnPruebas(undefined);
    }
    // Las escrituras sí ocurrieron a mitad de cada turno y quedaron confirmadas.
    expect(escrituras).toBeGreaterThan(20);
    const final = (
      await conLectura((tx) =>
        tx.query<{ total: string }>(
          "select sum(monto_cop)::text as total from compromisos_presupuesto where workspace_id = $1 and estado = 'vigente'",
          [WORKSPACE_DEMO],
        ),
      )
    ).rows[0].total;
    expect(BigInt(final) - BigInt(inicial)).toBe(BigInt(escrituras));
  }, 300_000);
});
