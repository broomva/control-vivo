/**
 * La constancia y el seguimiento sobre el escenario de demostración real
 * (semilla + 46 pasos), y las dos rutas ejecutadas como en una solicitud:
 * `generateMetadata` y la página, con una sola lectura entre ambas.
 */
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { join } from "node:path";
import * as kernel from "@control-vivo/kernel";
import { digitoVerificacionNit } from "@control-vivo/ontology";
import * as nextHeaders from "next/headers";
import * as nextServer from "next/server";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../../../packages/kernel/src/pruebas";
import { correrEscenario } from "../../../../scripts/demo/escenario";
import * as sesiones from "../sesion";
import { WORKSPACE_DEMO } from "../sesion";
import { construirSeguimiento } from ".";

// --- Una solicitud simulada ---------------------------------------------------
// Como en Next: React `cache` memoriza dentro de un render (fuera de uno, no
// memoriza); `headers()` devuelve el mismo objeto durante toda la solicitud.
// Si la página redirige o responde 404, Next hace un segundo render en la
// misma solicitud (la respuesta de error, con sus metadatos) y ese render
// abre un alcance de `cache` nuevo.
let solicitud: Map<unknown, Map<string, unknown>> | null = null;
let cabeceras: Headers | null = null;
function cacheDeSolicitud<A extends unknown[], R>(fn: (...args: A) => R) {
  return (...args: A): R => {
    if (!solicitud) return fn(...args);
    const porFuncion = solicitud.get(fn) ?? new Map<string, unknown>();
    solicitud.set(fn, porFuncion);
    const llave = JSON.stringify(args);
    if (!porFuncion.has(llave)) porFuncion.set(llave, fn(...args));
    return porFuncion.get(llave) as R;
  };
}
let lecturas = 0;
const leerReal = kernel.leerConstancia;
// Los módulos reales, copiados antes de reemplazarlos: `mock.module` cambia
// el módulo para todo el proceso, así que al terminar se devuelven tal cual.
const reales = {
  react: { ...React },
  "../sesion": { ...sesiones },
  "next/headers": { ...nextHeaders },
  "next/server": { ...nextServer },
  "@control-vivo/kernel": { ...kernel },
} as const;
let conSesion = true;
mock.module("../sesion", () => ({
  ...sesiones,
  sesionActual: async () =>
    conSesion ? { workspaceId: WORKSPACE_DEMO } : undefined,
}));
mock.module("react", () => ({ ...React, cache: cacheDeSolicitud }));
mock.module("next/headers", () => ({
  ...nextHeaders,
  headers: async () => {
    if (!cabeceras) throw new Error("headers() fuera de una solicitud");
    return cabeceras;
  },
}));
mock.module("next/server", () => ({
  ...nextServer,
  connection: async () => undefined,
}));
mock.module("@control-vivo/kernel", () => ({
  ...kernel,
  leerConstancia: (...args: Parameters<typeof leerReal>) => {
    lecturas++;
    return leerReal(...args);
  },
}));

interface Respuesta {
  estado: number;
  destino?: string;
  titulo: unknown;
  html: string;
  lecturas: number;
}

/** Corre metadatos y página de una ruta en una sola solicitud simulada. */
async function pedir(
  ruta: "constancia" | "seguimiento",
  actorId: string,
): Promise<Respuesta> {
  const modulo =
    ruta === "constancia"
      ? await import("@/app/constancia/[actorId]/page")
      : await import("@/app/constancia/[actorId]/seguimiento/page");
  solicitud = new Map();
  cabeceras = new Headers();
  lecturas = 0;
  const params = Promise.resolve({ actorId });
  try {
    const titulo =
      "generateMetadata" in modulo
        ? (await modulo.generateMetadata({ params } as never)).title
        : modulo.metadata.title;
    let respuesta: Respuesta;
    try {
      const html = renderToStaticMarkup(
        await modulo.default({ params } as never),
      );
      respuesta = { estado: 200, titulo, html, lecturas };
    } catch (error) {
      const digest = String((error as { digest?: string }).digest);
      const partes = digest.split(";");
      // El render de la respuesta de error: alcance de `cache` nuevo, misma
      // solicitud, y sus propios metadatos (el título que se envía).
      solicitud = new Map();
      const tituloDelError =
        "generateMetadata" in modulo
          ? (await modulo.generateMetadata({ params } as never)).title
          : titulo;
      respuesta = digest.startsWith("NEXT_REDIRECT")
        ? {
            estado: Number(partes[3]),
            destino: partes[2],
            titulo: tituloDelError,
            html: "",
            lecturas,
          }
        : {
            estado: Number(partes[1]),
            titulo: tituloDelError,
            html: "",
            lecturas,
          };
    }
    return respuesta;
  } finally {
    solicitud = null;
    cabeceras = null;
  }
}

const RAIZ = join(import.meta.dir, "../../../..");

describe("constancia y seguimiento sobre el escenario de demostración", () => {
  let base: BaseDePrueba;
  const actores: Record<string, string> = {};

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
    for (const a of await kernel.listarActores(WORKSPACE_DEMO)) {
      actores[a.nombre] = a.actorId;
    }
    // Un `privado` con documento de forma de NIT de empresa y un aporte.
    const numero = "901999555";
    const { datos } = await kernel.ejecutar({
      workspaceId: WORKSPACE_DEMO,
      actionId: "actor.registrar",
      payload: {
        nombre: "Comercializadora Privada de Prueba S.A.S.",
        tipo: "privado",
        nit: `${numero}-${digitoVerificacionNit(numero)}`,
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("constancia-escenario-privado"),
      usuario: { id: "prueba-coordinador", rol: "coordinador" },
    });
    actores.privado = (datos as { actorId: string }).actorId;
    await kernel.ejecutar({
      workspaceId: WORKSPACE_DEMO,
      actionId: "presupuesto.comprometer",
      payload: {
        actorId: actores.privado,
        montoCop: "1000000",
        soporte: "Carta privada de prueba",
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("constancia-escenario-privado-aporte"),
      usuario: { id: "prueba-coordinador", rol: "coordinador" },
    });
  });

  afterAll(async () => {
    await base.cerrar();
    for (const [nombre, real] of Object.entries(reales)) {
      mock.module(nombre, () => real);
    }
  });

  test("apartado, contratado y pagado cuadran con el tablero, rubro por rubro", async () => {
    const tablero = await kernel.leerTablero(WORKSPACE_DEMO);
    const porRubro = new Map<string, [bigint, bigint, bigint]>();
    for (const actorId of Object.values(actores)) {
      const lectura = await leerReal(WORKSPACE_DEMO, actorId, {
        conAsignaciones: true,
      });
      if (!lectura) continue;
      for (const f of construirSeguimiento(lectura, new Date()).fracciones) {
        const [a, c, p] = porRubro.get(f.rubro) ?? [0n, 0n, 0n];
        porRubro.set(f.rubro, [
          a + BigInt(f.apartadoCop),
          c + BigInt(f.contratadoCop),
          p + BigInt(f.pagadoCop),
        ]);
      }
    }
    const delTablero = (tablero?.rubros ?? [])
      .filter(
        (r) =>
          r.apartadaCop !== "0" ||
          r.contratadaCop !== "0" ||
          r.pagadaCop !== "0",
      )
      .map((r) => [r.nombre, r.apartadaCop, r.contratadaCop, r.pagadaCop])
      .sort();
    const delSeguimiento = [...porRubro.entries()]
      .map(([nombre, [a, c, p]]) => [nombre, String(a), String(c), String(p)])
      .sort();
    expect(delSeguimiento).toEqual(delTablero);
    expect(delTablero.length).toBeGreaterThan(0);
  });

  test("Manos Solidarias: contratado es lo aprobado sin pagar, como en el tablero", async () => {
    const r = await pedir(
      "seguimiento",
      actores["Fundación Manos Solidarias (demo)"],
    );
    expect(r.estado).toBe(200);
    const s = await leerReal(
      WORKSPACE_DEMO,
      actores["Fundación Manos Solidarias (demo)"],
      { conAsignaciones: true },
    );
    const seg = construirSeguimiento(s as kernel.LecturaConstancia, new Date());
    const asignado = (s?.asignaciones ?? [])
      .filter((a) => a.estado !== "apartada")
      .reduce((t, a) => t + BigInt(a.asignadoCop), 0n);
    expect(
      BigInt(seg.totales.contratadoCop) + BigInt(seg.totales.pagadoCop),
    ).toBe(asignado);
    // Con pagos parciales, contratado ya no es el monto aprobado.
    expect(BigInt(seg.totales.pagadoCop)).toBeGreaterThan(0n);
    expect(BigInt(seg.totales.contratadoCop)).toBeLessThan(asignado);
  });

  test("recibido parcial: 1.200 de 2.000 mercados de 90 M son 54 M, sin truncar la fracción", async () => {
    const lectura = await leerReal(
      WORKSPACE_DEMO,
      actores["Fundación Manos Solidarias (demo)"],
      { conAsignaciones: true },
    );
    const mercados = lectura?.asignaciones?.filter(
      (a) => a.rubroCodigo === "ALIMENTACION",
    );
    expect(mercados?.map((a) => [a.asignadoCop, a.recibidoCop])).toEqual([
      ["90000000", "54000000"],
    ]);
  });

  test("una solicitud, una lectura: título y cuerpo describen el mismo documento", async () => {
    const manos = actores["Fundación Manos Solidarias (demo)"];
    const a = await pedir("constancia", manos);
    expect(a).toMatchObject({
      estado: 200,
      titulo: "Constancia de aporte · Control Vivo",
      lecturas: 1,
    });
    expect(a.html).toContain("Constancia de aporte");
    expect(a.html).not.toContain("Seguimiento del aporte</h1>");
    const b = await pedir("seguimiento", manos);
    expect(b).toMatchObject({
      estado: 200,
      titulo: "Seguimiento del aporte · Control Vivo",
      lecturas: 1,
    });
    expect(b.html).toContain("Seguimiento del aporte</h1>");
  });

  test("sin compromiso vigente: la constancia redirige al seguimiento, con su título", async () => {
    const lecturaCoop = await leerReal(
      WORKSPACE_DEMO,
      actores["Agencia de Cooperación Horizonte (demo)"],
    );
    expect(lecturaCoop?.compromisos.every((c) => c.estado === "retirado")).toBe(
      true,
    );
    const coop = actores["Agencia de Cooperación Horizonte (demo)"];
    const r = await pedir("constancia", coop);
    expect(r).toMatchObject({
      estado: 307,
      destino: `/constancia/${coop}/seguimiento`,
      titulo: "Seguimiento del aporte · Control Vivo",
      lecturas: 1,
    });
    const b = await pedir("seguimiento", coop);
    expect(b.estado).toBe(200);
    expect(b.html).not.toContain("Constancia");
  });

  test("el nombre del privado solo se muestra en el espacio con sesión", async () => {
    for (const ruta of ["constancia", "seguimiento"] as const) {
      const r = await pedir(ruta, actores.privado);
      expect(r.estado).toBe(200);
      expect(r.html).toContain("Comercializadora Privada de Prueba S.A.S.");
      conSesion = false;
      try {
        expect(await pedir(ruta, actores.privado)).toMatchObject({
          estado: 404,
          lecturas: 0,
        });
      } finally {
        conSesion = true;
      }
    }
  });
});

// Corre después del `afterAll` de arriba: si los reemplazos se fugaran, el
// resto del proceso (otros archivos de prueba) vería módulos falsos.
describe("sin fugas: los módulos reemplazados vuelven a ser los reales", () => {
  test("Next, React y el kernel responden como fuera de una solicitud", async () => {
    const servidor = await import("next/server");
    await expect((async () => servidor.connection())()).rejects.toThrow(
      "outside a request scope",
    );
    const encabezados = await import("next/headers");
    await expect((async () => encabezados.headers())()).rejects.toThrow(
      "outside a request scope",
    );
    expect((await import("react")).cache).toBe(reales.react.cache);
    expect((await import("@control-vivo/kernel")).leerConstancia).toBe(
      leerReal,
    );
  });
});
