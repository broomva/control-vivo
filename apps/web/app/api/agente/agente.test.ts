/**
 * Las rutas del agente: solo la credencial del agente entra, el espacio sale
 * de su sesión y no de la petición, y nada se guarda en caché. Corre sobre un
 * espacio recién creado y vacío, así las lecturas también se prueban sin
 * registros.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import type { Catalogo } from "@/lib/agente";
import { type LeerSesionReal, sesionDesdeCabeceras } from "@/lib/sesion";
import {
  type BaseDePrueba,
  prepararBaseDePrueba,
} from "../../../../../packages/kernel/src/pruebas";
import { usarResolvedorSesionEnPruebas } from "../lecturas/compartido";
import { GET as getCatalogo } from "./catalogo/route";
import { urlBaseConfigurada } from "./compartido";
import { POST as postResponder } from "./responder/route";

const sinCookieNavegador: LeerSesionReal = async () => null;
const credencial = randomBytes(24).toString("hex");
let base: BaseDePrueba;
let workspaceId: string;
let otroWorkspaceId: string;

const ORIGEN = "http://agente.prueba";
const PUBLICA = "https://control-vivo.example";
const VARIABLES_URL = [
  "CONTROL_VIVO_URL_PUBLICA",
  "BETTER_AUTH_URL",
  "VERCEL_PROJECT_PRODUCTION_URL",
] as const;
const entornoPrevio = Object.fromEntries(
  VARIABLES_URL.map((v) => [v, process.env[v]]),
);
function fijarUrls(
  valores: Partial<Record<(typeof VARIABLES_URL)[number], string>>,
) {
  for (const v of VARIABLES_URL) {
    const valor = valores[v];
    if (valor === undefined) delete process.env[v];
    else process.env[v] = valor;
  }
}
const bearer = { authorization: `Bearer ${credencial}` };

beforeAll(async () => {
  fijarUrls({ CONTROL_VIVO_URL_PUBLICA: PUBLICA });
  base = await prepararBaseDePrueba();
  workspaceId = await base.crearWorkspace("Espacio del agente");
  otroWorkspaceId = await base.crearWorkspace("Otro espacio");
  usarResolvedorSesionEnPruebas((solicitud) =>
    sesionDesdeCabeceras(solicitud.headers, sinCookieNavegador, {
      NODE_ENV: "test",
      CONTROL_VIVO_AGENTE_TOKEN: credencial,
      CONTROL_VIVO_AGENTE_WORKSPACE: workspaceId,
    }),
  );
}, 60_000);

afterAll(async () => {
  usarResolvedorSesionEnPruebas();
  for (const v of VARIABLES_URL) {
    if (entornoPrevio[v] === undefined) delete process.env[v];
    else process.env[v] = entornoPrevio[v];
  }
  await base.cerrar();
}, 30_000);

const catalogo = (rol: string, cabeceras: Record<string, string>) =>
  getCatalogo(
    new Request(`${ORIGEN}/api/agente/catalogo?rol=${rol}`, {
      headers: cabeceras,
    }),
  );
const responder = (
  cuerpo: unknown,
  cabeceras: Record<string, string>,
  origen = ORIGEN,
) =>
  postResponder(
    new Request(`${origen}/api/agente/responder`, {
      method: "POST",
      headers: { "content-type": "application/json", ...cabeceras },
      body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo),
    }),
  );

describe("rutas del agente", () => {
  test("sin la credencial del agente: 401, también con una sesión de rol oficial", async () => {
    const plan = { intencion: "resumen", parametros: {} };
    const sinAgente: Record<string, string>[] = [
      {},
      { "x-demo-rol": "coordinador" },
      { "x-demo-rol": "auditor", "x-workspace-id": otroWorkspaceId },
      { authorization: `Bearer ${randomBytes(24).toString("hex")}` },
    ];
    for (const cabeceras of sinAgente) {
      const c = await catalogo("publico", cabeceras);
      const r = await responder({ rol: "publico", plan }, cabeceras);
      expect([c.status, r.status]).toEqual([401, 401]);
      expect(c.headers.get("cache-control")).toBe("no-store");
      expect(r.headers.get("cache-control")).toBe("no-store");
    }
  });

  test("con la credencial: catálogo por rol, sin caché, y un rol desconocido es 400", async () => {
    const publico = await catalogo("publico", bearer);
    expect(publico.status).toBe(200);
    expect(publico.headers.get("cache-control")).toBe("no-store");
    const ids = ((await publico.json()) as Catalogo).intenciones.map(
      (i) => i.id,
    );
    expect(ids).toContain("resumen");
    expect(ids).not.toContain("mis_pendientes");
    const oficial = (await (
      await catalogo("aprobador", bearer)
    ).json()) as Catalogo;
    expect(oficial.intenciones.map((i) => i.id)).toContain("mis_pendientes");
    expect((await catalogo("service_agent", bearer)).status).toBe(400);
    expect((await responder({ rol: "root", plan: {} }, bearer)).status).toBe(
      400,
    );
  });

  test("responder: el espacio sale de la sesión; un cuerpo inválido es la ayuda", async () => {
    const r = await responder(
      {
        rol: "publico",
        plan: { intencion: "resumen", parametros: {} },
        workspaceId: otroWorkspaceId,
      },
      { ...bearer, "x-workspace-id": otroWorkspaceId },
    );
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const datos = (await r.json()) as {
      intencionEfectiva: string;
      cuerpo: string;
    };
    expect(datos.intencionEfectiva).toBe("resumen");
    // Espacio vacío: nada comprometido, y los enlaces van sobre la URL pública.
    expect(datos.cuerpo).toContain("$ 0");
    expect(datos.cuerpo).toContain(`${PUBLICA}/#vista`);
    const roto = await responder("{no es json", bearer);
    expect(roto.status).toBe(400);
    const sinPlan = (await (
      await responder({ rol: "publico" }, bearer)
    ).json()) as {
      intencionEfectiva: string;
    };
    expect(sinPlan.intencionEfectiva).toBe("ayuda");
  });

  test("un espacio vacío responde todas las intenciones de todos los roles sin lanzar", async () => {
    for (const rol of [
      "publico",
      "coordinador",
      "ordenador",
      "aprobador",
      "receptor",
      "auditor",
    ]) {
      const cat = (await (await catalogo(rol, bearer)).json()) as Catalogo;
      for (const i of cat.intenciones) {
        const parametros: Record<string, string> = {};
        for (const p of i.parametros) {
          parametros[p.nombre] =
            p.tipo === "clave" ? (p.valores[0]?.clave ?? "x") : "Constructora";
        }
        const r = await responder(
          { rol, plan: { intencion: i.id, parametros } },
          bearer,
        );
        expect([rol, i.id, r.status]).toEqual([rol, i.id, 200]);
      }
    }
  }, 60_000);
  test("un Host, X-Forwarded-Host, Forwarded o X-Forwarded-Proto falsos no cambian el enlace", async () => {
    const plan = {
      rol: "publico",
      plan: { intencion: "resumen", parametros: {} },
    };
    const falsos: Array<[Record<string, string>, string]> = [
      [{}, ORIGEN],
      [{ host: "evil.example" }, ORIGEN],
      [{ "x-forwarded-host": "evil.example" }, ORIGEN],
      [{ forwarded: "host=evil.example;proto=http" }, ORIGEN],
      [{ "x-forwarded-proto": "http" }, ORIGEN],
      [
        {
          "x-forwarded-host": "evil.example",
          "x-forwarded-proto": "http",
          forwarded: "host=evil3.example",
        },
        "http://evil.example",
      ],
    ];
    for (const [cabeceras, origen] of falsos) {
      const r = await responder(plan, { ...bearer, ...cabeceras }, origen);
      const { cuerpo } = (await r.json()) as { cuerpo: string };
      const enlaces = cuerpo.match(/https?:\/\/\S+/g) ?? [];
      expect(enlaces.length).toBeGreaterThan(0);
      for (const enlace of enlaces) {
        expect([cabeceras, enlace.startsWith(`${PUBLICA}/`)]).toEqual([
          cabeceras,
          true,
        ]);
      }
      expect(cuerpo).not.toContain("evil");
    }
  });

  test("la base sale solo de la configuración, en orden; sin ninguna, 503", async () => {
    try {
      fijarUrls({ BETTER_AUTH_URL: "https://auth.example/api/auth" });
      expect(urlBaseConfigurada()).toBe("https://auth.example");
      fijarUrls({ VERCEL_PROJECT_PRODUCTION_URL: "cv.example" });
      expect(urlBaseConfigurada()).toBe("https://cv.example");
      fijarUrls({
        CONTROL_VIVO_URL_PUBLICA: "javascript:alert(1)",
        VERCEL_PROJECT_PRODUCTION_URL: "cv.example",
      });
      expect(urlBaseConfigurada()).toBe("https://cv.example");
      for (const valores of [
        {},
        { CONTROL_VIVO_URL_PUBLICA: "ftp://x.example" },
        { BETTER_AUTH_URL: " " },
      ]) {
        fijarUrls(valores);
        expect(urlBaseConfigurada()).toBeNull();
        const plan = {
          rol: "publico",
          plan: { intencion: "resumen", parametros: {} },
        };
        for (const r of [
          await responder(plan, { ...bearer, host: "evil.example" }),
          await catalogo("publico", bearer),
        ]) {
          expect(r.status).toBe(503);
          expect(r.headers.get("cache-control")).toBe("no-store");
          expect(
            ((await r.json()) as { error: { codigo: string } }).error.codigo,
          ).toBe("SIN_URL_PUBLICA");
        }
        // Sin credencial sigue siendo 401: la configuración no se revela.
        expect((await catalogo("publico", {})).status).toBe(401);
      }
    } finally {
      fijarUrls({ CONTROL_VIVO_URL_PUBLICA: PUBLICA });
    }
  });
});
