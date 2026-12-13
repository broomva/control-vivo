import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { conLectura, ejecutar } from "@control-vivo/kernel";
import {
  type LeerSesionReal,
  type Sesion,
  sesionDesdeCabeceras,
} from "@/lib/sesion";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../../../../../packages/kernel/src/pruebas";
import { usarResolvedorSesionEnPruebas } from "../../lecturas/compartido";
import { POST as postEnvio } from "./route";

const sinCookieNavegador: LeerSesionReal = async () => null;
const credencial = randomBytes(24).toString("hex");
const HASH_REMITENTE = createHash("sha256")
  .update("route-envio-remitente", "utf8")
  .digest("hex");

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

let base: BaseDePrueba;
let workspaceId: string;

const bearer = {
  authorization: `Bearer ${credencial}`,
  "content-type": "application/json",
};

const resolvedorDelAgente = (solicitud: Request) =>
  sesionDesdeCabeceras(solicitud.headers, sinCookieNavegador, {
    NODE_ENV: "test",
    CONTROL_VIVO_AGENTE_TOKEN: credencial,
    CONTROL_VIVO_AGENTE_WORKSPACE: workspaceId,
  });

async function admitirYReclamar(
  idProveedor: string,
  tokenReclamo: string,
  rol: "publico" | "coordinador",
) {
  await ejecutar({
    workspaceId,
    actionId: "agente.mensaje",
    mode: "commit",
    idempotencyKey: llaveDePrueba(`route-admitir-${idProveedor}`),
    usuario: { id: "agente", rol: "service_agent" },
    payload: {
      canal: "whatsapp",
      direccion: "entrante",
      rol,
      destinatarioHash: HASH_REMITENTE,
      idProveedor,
      estadoEntrega: "recibido",
      intencion: rol === "publico" ? "consulta_publica" : "consulta_mesa",
      longitudTexto: 15,
      enlaces: [],
    },
  });
  await ejecutar({
    workspaceId,
    actionId: "agente.mensaje",
    mode: "commit",
    idempotencyKey: llaveDePrueba(`route-reclamar-${idProveedor}`),
    usuario: { id: "agente", rol: "service_agent" },
    payload: {
      canal: "whatsapp",
      direccion: "entrante",
      rol,
      destinatarioHash: HASH_REMITENTE,
      idProveedor,
      estadoEntrega: "en_proceso",
      intencion: rol === "publico" ? "consulta_publica" : "consulta_mesa",
      longitudTexto: 15,
      enlaces: [],
      tokenReclamo,
    },
  });
}

beforeAll(async () => {
  fijarUrls({ CONTROL_VIVO_URL_PUBLICA: PUBLICA });
  base = await prepararBaseDePrueba();
  workspaceId = await base.crearWorkspace("Ruta Envio Agente");
  usarResolvedorSesionEnPruebas(resolvedorDelAgente);
}, 60_000);

afterAll(async () => {
  usarResolvedorSesionEnPruebas();
  fijarUrls(entornoPrevio);
  await base.cerrar();
}, 30_000);

describe("POST /api/agente/envio", () => {
  test("401 sin token y 401 para sesión sin procedencia token (aunque tenga rol service_agent)", async () => {
    const sinToken = await postEnvio(
      new Request("http://localhost/api/agente/envio", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          idProveedor: "wamid.401",
          tokenReclamo: randomUUID(),
          plan: { intencion: "resumen", parametros: {} },
        }),
      }),
    );
    expect(sinToken.status).toBe(401);

    const sesionNoToken: Sesion = {
      usuario: { id: "falso", rol: "service_agent" },
      nombre: "Demo Falso",
      workspaceId,
      procedencia: "demo",
    };
    usarResolvedorSesionEnPruebas(async () => sesionNoToken);
    try {
      const conDemo = await postEnvio(
        new Request("http://localhost/api/agente/envio", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            idProveedor: "wamid.401.demo",
            tokenReclamo: randomUUID(),
            plan: { intencion: "resumen", parametros: {} },
          }),
        }),
      );
      expect(conDemo.status).toBe(401);
    } finally {
      usarResolvedorSesionEnPruebas(resolvedorDelAgente);
    }
  });

  test("200 renderiza con el rol de la fila admitida, graba enviando y 409 en segundo intento (CAS)", async () => {
    const idPub = "wamid.route.pub.1";
    const tokPub = randomUUID();
    await admitirYReclamar(idPub, tokPub, "publico");

    // Intenta pedir `alertas` sobre una fila pública → el servidor responde `ayuda` (nunca /mesa/)
    const respPub = await postEnvio(
      new Request("http://localhost/api/agente/envio", {
        method: "POST",
        headers: bearer,
        body: JSON.stringify({
          idProveedor: idPub,
          tokenReclamo: tokPub,
          plan: { intencion: "alertas", parametros: {} },
        }),
      }),
    );
    expect(respPub.status).toBe(200);
    expect(respPub.headers.get("cache-control")).toBe("no-store");
    const bodyPub = (await respPub.json()) as {
      cuerpo: string;
      intencionEfectiva: string;
      hashRespuesta: string;
      segmentos: unknown[];
    };
    expect(bodyPub.intencionEfectiva).toBe("ayuda");
    expect(bodyPub.cuerpo).not.toContain("/mesa/");
    expect(bodyPub.hashRespuesta).toMatch(/^[0-9a-f]{64}$/);
    expect(Array.isArray(bodyPub.segmentos)).toBe(true);

    // Segundo intento sobre el mismo mensaje → CAS perdido → 409
    const resp409 = await postEnvio(
      new Request("http://localhost/api/agente/envio", {
        method: "POST",
        headers: bearer,
        body: JSON.stringify({
          idProveedor: idPub,
          tokenReclamo: tokPub,
          plan: { intencion: "resumen", parametros: {} },
        }),
      }),
    );
    expect(resp409.status).toBe(409);

    // Sobre una fila de funcionario (`coordinador`), `alertas` sí responde con enlace de Mesa
    const idOf = "wamid.route.oficial.1";
    const tokOf = randomUUID();
    await admitirYReclamar(idOf, tokOf, "coordinador");
    const respOf = await postEnvio(
      new Request("http://localhost/api/agente/envio", {
        method: "POST",
        headers: bearer,
        body: JSON.stringify({
          idProveedor: idOf,
          tokenReclamo: tokOf,
          plan: { intencion: "alertas", parametros: {} },
        }),
      }),
    );
    expect(respOf.status).toBe(200);
    const bodyOf = (await respOf.json()) as {
      cuerpo: string;
      intencionEfectiva: string;
    };
    expect(bodyOf.intencionEfectiva).toBe("alertas");
    expect(bodyOf.cuerpo).toContain(`${PUBLICA}/mesa/alertas`);
  });

  test("503 SIN_URL_PUBLICA cierra la fila admitida como fallido sin renderizar", async () => {
    const idSinUrl = "wamid.route.sin-url.1";
    const tokSinUrl = randomUUID();
    await admitirYReclamar(idSinUrl, tokSinUrl, "publico");

    fijarUrls({});
    try {
      const resp = await postEnvio(
        new Request("http://localhost/api/agente/envio", {
          method: "POST",
          headers: bearer,
          body: JSON.stringify({
            idProveedor: idSinUrl,
            tokenReclamo: tokSinUrl,
            plan: { intencion: "resumen", parametros: {} },
          }),
        }),
      );
      expect(resp.status).toBe(503);
      const json = (await resp.json()) as {
        error?: { codigo?: string };
      };
      expect(json.error?.codigo).toBe("SIN_URL_PUBLICA");
    } finally {
      fijarUrls({ CONTROL_VIVO_URL_PUBLICA: PUBLICA });
    }

    const fila = await conLectura(async (tx) => {
      const r = await tx.query<{ estado: string }>(
        `select estado from agente_mensajes
          where workspace_id = $1 and id_proveedor = $2`,
        [workspaceId, idSinUrl],
      );
      return r.rows[0];
    });
    expect(fila.estado).toBe("fallido");
  });
});
