import { describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import {
  cabecerasDemoPermitidas,
  type Entorno,
  errorConfiguracionAgente,
  type LeerSesionReal,
  normalizarWorkspace,
  sesionDesdeCabeceras,
  WORKSPACE_DEMO,
} from "./sesion";

// Se generan en cada corrida: ningún literal que parezca credencial.
const TOKEN = randomBytes(24).toString("hex");
const OTRO = randomBytes(24).toString("hex");
const WS_AGENTE = "22222222-2222-4222-8222-222222222222";

const sinSesion: LeerSesionReal = async () => null;
const conSesion =
  (rol: string, workspaceId: string): LeerSesionReal =>
  async () => ({ user: { id: "u-1", name: "Persona", rol, workspaceId } });

const desarrollo: Entorno = {
  NODE_ENV: "development",
  CONTROL_VIVO_AGENTE_TOKEN: TOKEN,
  CONTROL_VIVO_AGENTE_WORKSPACE: WS_AGENTE,
};
const produccion: Entorno = { ...desarrollo, NODE_ENV: "production" };

function cabeceras(valores: Record<string, string>): Headers {
  return new Headers(valores);
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

describe("credencial del agente", () => {
  test("sin cabeceras no hay sesión", async () => {
    expect(
      await sesionDesdeCabeceras(cabeceras({}), sinSesion, produccion),
    ).toBeUndefined();
    expect(
      await sesionDesdeCabeceras(cabeceras({}), sinSesion, desarrollo),
    ).toBeUndefined();
  });

  test("el token correcto da service_agent con el workspace del servidor", async () => {
    const sesion = await sesionDesdeCabeceras(
      cabeceras({ ...bearer(TOKEN), "x-workspace-id": WORKSPACE_DEMO }),
      sinSesion,
      produccion,
    );
    expect(sesion?.usuario).toEqual({ id: "agente", rol: "service_agent" });
    expect(sesion?.workspaceId).toBe(WS_AGENTE);
  });

  test("sin espacio operativo el token nunca abre el espacio sembrado", async () => {
    for (const valor of [
      undefined,
      "",
      "invalido",
      WORKSPACE_DEMO,
      " " + WORKSPACE_DEMO,
    ]) {
      expect(
        await sesionDesdeCabeceras(
          cabeceras({
            ...bearer(TOKEN),
            "x-workspace-id": WS_AGENTE,
            "x-demo-rol": "auditor",
          }),
          sinSesion,
          { ...produccion, CONTROL_VIVO_AGENTE_WORKSPACE: valor },
        ),
      ).toBeUndefined();
    }
  });

  test("un token equivocado o mal formado no da sesión ni cae a las cabeceras demo", async () => {
    for (const autorizacion of [
      `Bearer ${OTRO}`,
      `Bearer ${TOKEN.slice(0, -1)}`,
      `Bearer ${TOKEN}x`,
      "Bearer",
      "Bearer ",
      `Basic ${TOKEN}`,
      `bearer${TOKEN}`,
      `Bearer ${TOKEN} extra`,
    ]) {
      expect(
        await sesionDesdeCabeceras(
          cabeceras({
            authorization: autorizacion,
            "x-demo-rol": "coordinador",
          }),
          sinSesion,
          desarrollo,
        ),
      ).toBeUndefined();
    }
  });

  test("sin la variable del token, o con una corta, el camino está apagado", async () => {
    for (const entorno of [
      { NODE_ENV: "production" },
      { NODE_ENV: "production", CONTROL_VIVO_AGENTE_TOKEN: "" },
      { NODE_ENV: "production", CONTROL_VIVO_AGENTE_TOKEN: TOKEN.slice(0, 31) },
    ] satisfies Entorno[]) {
      for (const enviado of ["", TOKEN.slice(0, 31), TOKEN]) {
        expect(
          await sesionDesdeCabeceras(
            cabeceras({ authorization: `Bearer ${enviado}` }),
            sinSesion,
            entorno,
          ),
        ).toBeUndefined();
      }
    }
  });

  test("token correcto más x-demo-rol: coordinador sigue siendo service_agent", async () => {
    for (const entorno of [desarrollo, produccion]) {
      const sesion = await sesionDesdeCabeceras(
        cabeceras({
          ...bearer(TOKEN),
          "x-demo-rol": "coordinador",
          "x-workspace-id": WORKSPACE_DEMO,
        }),
        sinSesion,
        entorno,
      );
      expect(sesion?.usuario.rol).toBe("service_agent");
      expect(sesion?.workspaceId).toBe(WS_AGENTE);
    }
  });
});

describe("cabeceras de demostración", () => {
  test("en producción, solo cabeceras: no hay sesión", async () => {
    expect(
      await sesionDesdeCabeceras(
        cabeceras({ "x-demo-rol": "coordinador", "x-workspace-id": WS_AGENTE }),
        sinSesion,
        produccion,
      ),
    ).toBeUndefined();
  });

  test("fuera de producción, x-demo-rol sigue sirviendo para scripts", async () => {
    const sesion = await sesionDesdeCabeceras(
      cabeceras({ "x-demo-rol": "auditor" }),
      sinSesion,
      desarrollo,
    );
    expect(sesion?.usuario).toEqual({ id: "demo-auditor", rol: "auditor" });
  });
});

describe("sesión de Better Auth", () => {
  test("manda sobre el token y las cabeceras; rol y workspace salen del usuario", async () => {
    const sesion = await sesionDesdeCabeceras(
      cabeceras({ ...bearer(TOKEN), "x-demo-rol": "coordinador" }),
      conSesion("receptor", WS_AGENTE),
      produccion,
    );
    expect(sesion?.usuario).toEqual({ id: "u-1", rol: "receptor" });
    expect(sesion?.workspaceId).toBe(WS_AGENTE);
  });

  test("una sesión del espacio sembrado no abre la Mesa", async () => {
    expect(
      await sesionDesdeCabeceras(
        cabeceras({}),
        conSesion("receptor", WORKSPACE_DEMO),
        produccion,
      ),
    ).toBeUndefined();
  });
  test("una sesión de navegador con rol service_agent no da sesión", async () => {
    for (const entorno of [desarrollo, produccion]) {
      expect(
        await sesionDesdeCabeceras(
          cabeceras({}),
          conSesion("service_agent", WORKSPACE_DEMO),
          entorno,
        ),
      ).toBeUndefined();
      // Tampoco con cabeceras de demostración: la sesión manda y no vale.
      expect(
        await sesionDesdeCabeceras(
          cabeceras({ "x-demo-rol": "coordinador" }),
          conSesion("service_agent", WORKSPACE_DEMO),
          entorno,
        ),
      ).toBeUndefined();
    }
  });

  test("un usuario sin rol válido no tiene sesión", async () => {
    expect(
      await sesionDesdeCabeceras(
        cabeceras({}),
        conSesion("jefe", WORKSPACE_DEMO),
        desarrollo,
      ),
    ).toBeUndefined();
  });
});

describe("cabeceras de demostración solo en desarrollo local", () => {
  const soloCabeceras = cabeceras({ "x-demo-rol": "coordinador" });

  test("VERCEL=1 o VERCEL_ENV con NODE_ENV=development: sin sesión", async () => {
    for (const entorno of [
      { NODE_ENV: "development", VERCEL: "1" },
      { NODE_ENV: "development", VERCEL_ENV: "preview" },
      { NODE_ENV: "test", VERCEL_ENV: "production" },
    ] satisfies Entorno[]) {
      expect(cabecerasDemoPermitidas(entorno)).toBe(false);
      expect(
        await sesionDesdeCabeceras(soloCabeceras, sinSesion, entorno),
      ).toBeUndefined();
    }
  });

  test("NODE_ENV ausente u otro valor: sin sesión", async () => {
    for (const entorno of [
      {},
      { NODE_ENV: "" },
      { NODE_ENV: "staging" },
      { NODE_ENV: "Development" },
    ] satisfies Entorno[]) {
      expect(
        await sesionDesdeCabeceras(soloCabeceras, sinSesion, entorno),
      ).toBeUndefined();
    }
  });

  test("development o test sin despliegue: sí", async () => {
    for (const NODE_ENV of ["development", "test"]) {
      const sesion = await sesionDesdeCabeceras(soloCabeceras, sinSesion, {
        NODE_ENV,
      });
      expect(sesion?.usuario.rol).toBe("coordinador");
    }
  });
});

describe("workspace canónico", () => {
  test("normalizarWorkspace pasa a minúsculas y rechaza lo que no es UUID", () => {
    expect(normalizarWorkspace("AbCdEf01-2345-4789-8aBc-DEF012345678")).toBe(
      "abcdef01-2345-4789-8abc-def012345678",
    );
    for (const malo of ["", "demo", `${WS_AGENTE}x`, "1111", 42, null]) {
      expect(normalizarWorkspace(malo)).toBeUndefined();
    }
  });

  test("los tres caminos devuelven el workspace en minúsculas", async () => {
    const mayus = "ABCDEF01-2345-4789-8ABC-DEF012345678";
    const minus = mayus.toLowerCase();
    const agente = await sesionDesdeCabeceras(
      cabeceras(bearer(TOKEN)),
      sinSesion,
      { ...produccion, CONTROL_VIVO_AGENTE_WORKSPACE: mayus },
    );
    const demo = await sesionDesdeCabeceras(
      cabeceras({ "x-demo-rol": "auditor", "x-workspace-id": mayus }),
      sinSesion,
      desarrollo,
    );
    const real = await sesionDesdeCabeceras(
      cabeceras({}),
      conSesion("receptor", mayus),
      produccion,
    );
    expect([agente, demo, real].map((s) => s?.workspaceId)).toEqual([
      minus,
      minus,
      minus,
    ]);
  });

  test("un workspace que no es UUID deja la petición sin sesión", async () => {
    expect(
      await sesionDesdeCabeceras(cabeceras(bearer(TOKEN)), sinSesion, {
        ...produccion,
        CONTROL_VIVO_AGENTE_WORKSPACE: "demo",
      }),
    ).toBeUndefined();
    expect(
      await sesionDesdeCabeceras(
        cabeceras({ "x-demo-rol": "auditor", "x-workspace-id": "x' or 1=1" }),
        sinSesion,
        desarrollo,
      ),
    ).toBeUndefined();
  });
});

test("el diagnóstico de configuración solo aparece con credencial válida", async () => {
  const entorno = { CONTROL_VIVO_AGENTE_TOKEN: TOKEN };
  const error = errorConfiguracionAgente(cabeceras(bearer(TOKEN)), entorno);
  expect(error?.status).toBe(503);
  expect(await error?.text()).toContain("CONTROL_VIVO_AGENTE_WORKSPACE");
  expect(
    errorConfiguracionAgente(cabeceras(bearer(OTRO)), entorno),
  ).toBeUndefined();
});
