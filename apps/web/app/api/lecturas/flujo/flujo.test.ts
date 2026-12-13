import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { ejecutar } from "@control-vivo/kernel";
import type { Rol } from "@control-vivo/ontology";
import { type LeerSesionReal, sesionDesdeCabeceras } from "@/lib/sesion";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../../../../../packages/kernel/src/pruebas";
import { usarResolvedorSesionEnPruebas } from "../compartido";
import { GET as getFlujo } from "./route";

const sinCookieNavegador: LeerSesionReal = async () => null;

/**
 * La identidad de servicio solo sale del token, nunca de `x-demo-rol`. En
 * estas pruebas el token de servicio de prueba trae su espacio en
 * `x-workspace-id`, como si el agente estuviera configurado para ese espacio.
 */
const credencialServicio = randomBytes(24).toString("hex");
const resolvedorDePrueba = (solicitud: Request) => {
  const deServicio =
    solicitud.headers.get("authorization") === `Bearer ${credencialServicio}`;
  return sesionDesdeCabeceras(
    solicitud.headers,
    sinCookieNavegador,
    deServicio
      ? {
          ...process.env,
          CONTROL_VIVO_AGENTE_TOKEN: credencialServicio,
          CONTROL_VIVO_AGENTE_WORKSPACE:
            solicitud.headers.get("x-workspace-id") ?? undefined,
        }
      : process.env,
  );
};
const cabecerasDeSesion = (
  rol: string,
  wsId: string,
): Record<string, string> =>
  rol === "service_agent"
    ? { authorization: `Bearer ${credencialServicio}`, "x-workspace-id": wsId }
    : { "x-demo-rol": rol, "x-workspace-id": wsId };

let base: BaseDePrueba;
let workspaceId: string;
let otroWorkspaceId: string;

function solicitudConSesion(
  rol = "service_agent",
  wsId = workspaceId,
): Request {
  return new Request("http://localhost/api/lecturas/flujo", {
    headers: cabecerasDeSesion(rol, wsId),
  });
}

async function accion(
  ws: string,
  actionId: string,
  payload: unknown,
  rol: Rol = "coordinador",
) {
  const r = await ejecutar({
    workspaceId: ws,
    actionId,
    payload,
    usuario: { rol, id: rol },
    mode: "commit",
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
  });
  expect(r.decision).not.toBe("bloqueado");
  return r;
}

async function comprometer(ws: string, nombre: string, montoCop: string) {
  const actor = await accion(ws, "actor.registrar", {
    nombre,
    tipo: "publico",
    nit: "800100200-5",
  });
  await accion(ws, "presupuesto.comprometer", {
    actorId: actor.datos.actorId,
    montoCop,
    soporte: "Acta de prueba",
  });
}

function restaurarResolvedorDemo() {
  usarResolvedorSesionEnPruebas(resolvedorDePrueba);
}

beforeAll(async () => {
  restaurarResolvedorDemo();
  base = await prepararBaseDePrueba();
  workspaceId = await base.crearWorkspace("Fondo Flujo Demo");
  otroWorkspaceId = await base.crearWorkspace("Otro Fondo Aislado");
  await comprometer(workspaceId, "Gobernación Ficticia del Flujo", "1000000");
  await comprometer(otroWorkspaceId, "Entidad del Otro Espacio", "500000");
}, 60_000);

afterAll(async () => {
  usarResolvedorSesionEnPruebas();
  await base.cerrar();
}, 60_000);

describe("GET /api/lecturas/flujo", () => {
  test("responde 401 SIN_SESION sin sesión", async () => {
    const resp = await getFlujo(
      new Request("http://localhost/api/lecturas/flujo"),
    );
    expect(resp.status).toBe(401);
    expect((await resp.json()).error.codigo).toBe("SIN_SESION");
  });

  test("devuelve el flujo del espacio de la sesión, sin cache y aislado", async () => {
    const resp = await getFlujo(solicitudConSesion());
    expect(resp.status).toBe(200);
    expect(resp.headers.get("cache-control")).toBe("no-store");
    const cuerpo = await resp.json();
    expect(cuerpo.capas).toEqual([
      "aportante",
      "fondo",
      "rubro",
      "proveedor",
      "etapa",
    ]);
    expect(cuerpo.nodos).toContainEqual({
      id: "aportante:gobernacion-ficticia-del-flujo",
      capa: "aportante",
      etiqueta: "Gobernación Ficticia del Flujo",
      valorCop: "1000000",
    });
    expect(cuerpo.nodos).toContainEqual({
      id: "etapa:disponible",
      capa: "etapa",
      etiqueta: "Disponible",
      valorCop: "1000000",
    });
    expect(typeof cuerpo.ultimoEvento).toBe("string");
    expect(Number.isNaN(Date.parse(cuerpo.actualizadoEn))).toBe(false);
    expect(JSON.stringify(cuerpo)).not.toContain("Otro Espacio");

    const otro = await (
      await getFlujo(solicitudConSesion("coordinador", otroWorkspaceId))
    ).json();
    expect(JSON.stringify(otro)).not.toContain("Flujo Demo");
    expect(otro.nodos).toContainEqual({
      id: "fondo:otro-fondo-aislado",
      capa: "fondo",
      etiqueta: "Otro Fondo Aislado",
      valorCop: "500000",
    });
  });

  test("responde 404 WORKSPACE_DESCONOCIDO para un espacio que no existe", async () => {
    const resp = await getFlujo(
      solicitudConSesion(
        "service_agent",
        "00000000-0000-4000-8000-000000000000",
      ),
    );
    expect(resp.status).toBe(404);
    expect((await resp.json()).error).toEqual({
      codigo: "WORKSPACE_DESCONOCIDO",
      mensaje: "El espacio de trabajo no existe.",
    });
  });

  test("el agente entra con su token y su espacio; un token equivocado no", async () => {
    const token = randomBytes(24).toString("hex");
    const entorno = {
      NODE_ENV: "production",
      CONTROL_VIVO_AGENTE_TOKEN: token,
      CONTROL_VIVO_AGENTE_WORKSPACE: workspaceId,
    };
    usarResolvedorSesionEnPruebas((solicitud) =>
      sesionDesdeCabeceras(solicitud.headers, sinCookieNavegador, entorno),
    );
    try {
      const conToken = (valor: string) =>
        new Request("http://localhost/api/lecturas/flujo", {
          headers: { authorization: `Bearer ${valor}` },
        });
      const valida = await getFlujo(conToken(token));
      expect(valida.status).toBe(200);
      expect((await valida.json()).nodos[0].etiqueta).toBe(
        "Gobernación Ficticia del Flujo",
      );
      const equivocada = await getFlujo(
        conToken(randomBytes(24).toString("hex")),
      );
      expect(equivocada.status).toBe(401);
      expect((await equivocada.json()).error.codigo).toBe("SIN_SESION");
    } finally {
      restaurarResolvedorDemo();
    }
  });
});
