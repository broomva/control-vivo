/**
 * Las rutas del agente: solo la credencial del agente entra, el espacio sale
 * de su sesión y no de la petición, y nada se guarda en caché. Corre sobre dos
 * espacios recién creados, cada uno con un solo aporte de monto distinto, así
 * una respuesta del espacio equivocado se nota.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomBytes, randomUUID } from "node:crypto";
import { ejecutar } from "@control-vivo/kernel";
import { digitoVerificacionNit } from "@control-vivo/ontology";
import { type Catalogo, catalogoAgente } from "@/lib/agente";
import {
  type LeerSesionReal,
  type Sesion,
  sesionDesdeCabeceras,
} from "@/lib/sesion";
import {
  type BaseDePrueba,
  llaveDePrueba,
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
const resolvedorDelAgente = (solicitud: Request) =>
  sesionDesdeCabeceras(solicitud.headers, sinCookieNavegador, {
    NODE_ENV: "test",
    CONTROL_VIVO_AGENTE_TOKEN: credencial,
    CONTROL_VIVO_AGENTE_WORKSPACE: workspaceId,
  });

/** Un aporte vigente en el espacio, de un actor público inventado. */
async function aportar(ws: string, documento: string, montoCop: string) {
  const usuario = { id: "prueba-coordinador", rol: "coordinador" as const };
  const actor = await ejecutar({
    workspaceId: ws,
    actionId: "actor.registrar",
    payload: {
      nombre: "Fondo de prueba",
      tipo: "publico",
      nit: `${documento}-${digitoVerificacionNit(documento)}`,
    },
    mode: "commit",
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
    usuario,
  });
  const aporte = await ejecutar({
    workspaceId: ws,
    actionId: "presupuesto.comprometer",
    payload: {
      actorId: actor.datos.actorId,
      montoCop,
      soporte: "Acta de prueba",
    },
    mode: "commit",
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
    usuario,
  });
  expect([actor.ok, aporte.ok]).toEqual([true, true]);
}

beforeAll(async () => {
  fijarUrls({ CONTROL_VIVO_URL_PUBLICA: PUBLICA });
  base = await prepararBaseDePrueba();
  workspaceId = await base.crearWorkspace("Espacio del agente");
  otroWorkspaceId = await base.crearWorkspace("Otro espacio");
  await aportar(workspaceId, "800111222", "3000000");
  await aportar(otroWorkspaceId, "800333444", "7000000");
  usarResolvedorSesionEnPruebas(resolvedorDelAgente);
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
      { "x-demo-rol": "service_agent" },
      { "x-demo-rol": "service_agent", "x-workspace-id": workspaceId },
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

  test("un UUID sin espacio limita incluso a un rol oficial a SECOP", async () => {
    const catalogo = await catalogoAgente(
      { urlBase: PUBLICA, atlas: async () => null },
      { workspaceId: randomUUID(), rol: "coordinador" },
    );
    const ids = catalogo.intenciones.map((i) => i.id);
    expect(ids).toContain("contratos_sismo");
    expect(ids).not.toContain("resumen");
    expect(ids).not.toContain("mis_pendientes");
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
        rol: "coordinador",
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
    // El total es el del espacio del token, no el del espacio pedido.
    expect(datos.cuerpo).toContain(
      "Total comprometido por los aportantes: $ 3.000.000",
    );
    expect(datos.cuerpo).not.toContain("7.000.000");
    expect(datos.cuerpo).toContain(`${PUBLICA}/vista#vista`);
    const roto = await responder("{no es json", bearer);
    expect(roto.status).toBe(400);
    const sinPlan = (await (
      await responder({ rol: "publico" }, bearer)
    ).json()) as {
      intencionEfectiva: string;
    };
    expect(sinPlan.intencionEfectiva).toBe("ayuda");
  });

  test("un espacio casi vacío responde todas las intenciones de todos los roles sin lanzar", async () => {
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
  test("B3. la identidad de servicio solo sale del token: ni la cabecera de demostración ni otra procedencia", async () => {
    // En la sesión: la cabecera de demostración nunca da el rol de servicio.
    const demo = (rol: string) =>
      sesionDesdeCabeceras(
        new Headers({ "x-demo-rol": rol, "x-workspace-id": workspaceId }),
        sinCookieNavegador,
        { NODE_ENV: "test" },
      );
    expect(await demo("service_agent")).toBeUndefined();
    expect((await demo("coordinador"))?.procedencia).toBe("demo");
    expect(
      (await resolvedorDelAgente(new Request(ORIGEN, { headers: bearer })))
        ?.procedencia,
    ).toBe("token");
    // En la ruta: una sesión de servicio que no vino del token es 401.
    try {
      for (const procedencia of ["demo", "navegador"] as const) {
        const falsa: Sesion = {
          usuario: { id: "falso", rol: "service_agent" },
          workspaceId,
          nombre: "Sesión de servicio falsa",
          procedencia,
        };
        usarResolvedorSesionEnPruebas(async () => falsa);
        const c = await catalogo("publico", {});
        const r = await responder(
          { rol: "publico", plan: { intencion: "resumen", parametros: {} } },
          {},
        );
        expect([procedencia, c.status, r.status]).toEqual([
          procedencia,
          401,
          401,
        ]);
      }
    } finally {
      usarResolvedorSesionEnPruebas(resolvedorDelAgente);
    }
  });
});
