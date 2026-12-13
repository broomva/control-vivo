import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { conTransaccion } from "@control-vivo/kernel";
import { type LeerSesionReal, sesionDesdeCabeceras } from "@/lib/sesion";
import {
  type BaseDePrueba,
  prepararBaseDePrueba,
} from "../../../../../../packages/kernel/src/pruebas";
import { usarResolvedorSesionEnPruebas } from "../compartido";
import { GET as getPrioridad } from "./route";

const sinCookieNavegador: LeerSesionReal = async () => null;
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

function solicitud(
  ruta: string,
  wsId?: string,
  rol: "service_agent" | "auditor" | "sin_sesion" = "service_agent",
): Request {
  const headers: Record<string, string> = {};
  if (rol === "service_agent" && wsId) {
    headers.authorization = `Bearer ${credencialServicio}`;
    headers["x-workspace-id"] = wsId;
  } else if (rol === "auditor" && wsId) {
    headers["x-demo-rol"] = "auditor";
    headers["x-workspace-id"] = wsId;
  }
  return new Request(`http://localhost${ruta}`, { headers });
}

describe("GET /api/lecturas/prioridad", () => {
  let base: BaseDePrueba;

  beforeAll(async () => {
    base = await prepararBaseDePrueba();
    usarResolvedorSesionEnPruebas(resolvedorDePrueba);
  });

  afterAll(async () => {
    usarResolvedorSesionEnPruebas();
    await base.cerrar();
  });

  test("rechaza solicitudes sin sesión y parámetros inválidos", async () => {
    const ws = await base.crearWorkspace("Prioridad auth");
    const sinSesion = await getPrioridad(
      solicitud("/api/lecturas/prioridad", undefined, "sin_sesion"),
    );
    expect(sinSesion.status).toBe(401);

    const nivelMalo = await getPrioridad(
      solicitud("/api/lecturas/prioridad?nivel=critico", ws),
    );
    expect(nivelMalo.status).toBe(400);

    const limiteMalo = await getPrioridad(
      solicitud("/api/lecturas/prioridad?limite=0", ws),
    );
    expect(limiteMalo.status).toBe(400);
  });

  test("devuelve alertas abiertas ordenadas con puntaje, partes y explicación y reacciona a resoluciones en Mesa", async () => {
    const ws = await base.crearWorkspace("Prioridad HTTP");

    const { idAjena, idParecida } = await conTransaccion(async (tx) => {
      const a1 = await tx.query<{ id: string }>(
        `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado, creado_en)
         values ($1, 'revision', 'PROVEEDOR_ACTIVIDAD_AJENA', 'Actividad ajena', '{"montoCop":"30000000"}'::jsonb, 'abierta', '2026-12-13T10:00:00Z')
         returning id`,
        [ws],
      );
      const a2 = await tx.query<{ id: string }>(
        `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado, creado_en)
         values ($1, 'revision', 'FACTURA_PARECIDA', 'Factura parecida', '{"montoCop":"10000000"}'::jsonb, 'abierta', '2026-12-13T10:01:00Z')
         returning id`,
        [ws],
      );
      await tx.query(
        `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado)
         values ($1, 'aviso', 'AGENTE_NOTA', 'Traza interna', '{}'::jsonb, 'abierta')`,
        [ws],
      );
      return {
        confirmar: true,
        valor: { idAjena: a1.rows[0].id, idParecida: a2.rows[0].id },
      };
    });

    const respAntes = await getPrioridad(
      solicitud("/api/lecturas/prioridad", ws),
    );
    expect(respAntes.status).toBe(200);
    expect(respAntes.headers.get("cache-control")).toBe("no-store");
    const cuerpoAntes = await respAntes.json();
    expect(cuerpoAntes.total).toBe(2);
    expect(cuerpoAntes.totalDesenlaces).toBe(0);
    expect(cuerpoAntes.alertas.map((a: { id: string }) => a.id)).toEqual([
      idAjena,
      idParecida,
    ]);

    // Confirmar 7 de 9 FACTURA_PARECIDA y descartar 4 de 4 PROVEEDOR_ACTIVIDAD_AJENA.
    await conTransaccion(async (tx) => {
      for (let i = 0; i < 7; i++) {
        await tx.query(
          `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado, resolucion, resuelta_en, resuelta_por)
           values ($1, 'revision', 'FACTURA_PARECIDA', 'Confirmada', '{}'::jsonb, 'resuelta', 'confirmada', now(), 'auditor-1')`,
          [ws],
        );
      }
      for (let i = 0; i < 2; i++) {
        await tx.query(
          `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado, resolucion, resuelta_en, resuelta_por)
           values ($1, 'revision', 'FACTURA_PARECIDA', 'Descartada', '{}'::jsonb, 'resuelta', 'descartada', now(), 'auditor-1')`,
          [ws],
        );
      }
      for (let i = 0; i < 4; i++) {
        await tx.query(
          `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado, resolucion, resuelta_en, resuelta_por)
           values ($1, 'revision', 'PROVEEDOR_ACTIVIDAD_AJENA', 'Descartada', '{}'::jsonb, 'resuelta', 'descartada', now(), 'auditor-1')`,
          [ws],
        );
      }
      return { confirmar: true, valor: undefined };
    });

    const respDespues = await getPrioridad(
      solicitud("/api/lecturas/prioridad?nivel=revision&limite=1", ws),
    );
    expect(respDespues.status).toBe(200);
    const cuerpoDespues = await respDespues.json();
    expect(cuerpoDespues.total).toBe(2);
    expect(cuerpoDespues.devueltas).toBe(1);
    expect(cuerpoDespues.truncado).toBe(true);
    expect(cuerpoDespues.totalDesenlaces).toBe(13);
    expect(cuerpoDespues.alertas[0]).toMatchObject({
      id: idParecida,
      codigo: "FACTURA_PARECIDA",
      montoCop: "10000000",
      explicacion: "Este tipo de alerta se confirmó 7 de 9 veces en esta Mesa.",
      partes: {
        severidadBase: 60,
        porRegla: {
          confirmadas: 7,
          descartadas: 2,
          resueltas: 9,
        },
      },
    });
    expect(JSON.stringify(cuerpoDespues)).not.toContain("nit");
  });
});
