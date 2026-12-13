import { describe, expect, test } from "bun:test";
import type { ReciboSincronizacionSecop } from "@control-vivo/kernel";
import vercelConfig from "../../../../vercel.json";
import { crearHandlerCronCorte } from "./handler";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const SECRETO = "secreto-cron-prueba-local";

function reciboEjemplo(): ReciboSincronizacionSecop {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    workspaceId: WORKSPACE_ID,
    origen: "cron",
    estado: "completada",
    iniciadoEn: "2026-12-12T15:00:00.000Z",
    terminadoEn: "2026-12-12T15:00:03.000Z",
    marcaAguaAnterior: "2026-12-12T14:30:00.000Z",
    marcaAguaNueva: "2026-12-12T15:00:00.000Z",
    marcasAgua: {
      contratos: "2026-12-12T15:00:00.000Z",
      facturas: "2026-12-12T14:45:00.000Z",
      pagos: "2026-12-12T14:50:00.000Z",
    },
    filasVistas: 4,
    filasNuevas: 1,
    filasCambiadas: 1,
    alertasProducidas: 1,
    eventosNuevos: 2,
    topeAlcanzado: false,
    error: null,
  };
}

describe("ruta protegida /api/cron/corte", () => {
  test("devuelve 503 y no ejecuta nada si CRON_SECRET no está configurado", async () => {
    let llamadas = 0;
    const handler = crearHandlerCronCorte({
      entorno: { CONTROL_VIVO_AGENTE_WORKSPACE: WORKSPACE_ID },
      sincronizar: async () => {
        llamadas++;
        return reciboEjemplo();
      },
    });

    const respuesta = await handler(
      new Request("https://controlvivo.local/api/cron/corte"),
    );
    expect(respuesta.status).toBe(503);
    expect(llamadas).toBe(0);
  });

  test("rechaza con 401 sin cabecera Authorization o con token incorrecto", async () => {
    let llamadas = 0;
    const handler = crearHandlerCronCorte({
      entorno: {
        CRON_SECRET: SECRETO,
        CONTROL_VIVO_AGENTE_WORKSPACE: WORKSPACE_ID,
      },
      sincronizar: async () => {
        llamadas++;
        return reciboEjemplo();
      },
    });

    const sinCabecera = await handler(
      new Request("https://controlvivo.local/api/cron/corte"),
    );
    expect(sinCabecera.status).toBe(401);

    const tokenMalo = await handler(
      new Request("https://controlvivo.local/api/cron/corte", {
        headers: { authorization: "Bearer otro-secreto" },
      }),
    );
    expect(tokenMalo.status).toBe(401);

    const esquemaMalo = await handler(
      new Request("https://controlvivo.local/api/cron/corte", {
        headers: { authorization: `Basic ${SECRETO}` },
      }),
    );
    expect(esquemaMalo.status).toBe(401);
    expect(llamadas).toBe(0);
  });

  test("devuelve 503 si falta el UUID del espacio operativo", async () => {
    let llamadas = 0;
    const handler = crearHandlerCronCorte({
      entorno: { CRON_SECRET: SECRETO },
      sincronizar: async () => {
        llamadas++;
        return reciboEjemplo();
      },
    });

    const respuesta = await handler(
      new Request("https://controlvivo.local/api/cron/corte", {
        headers: { authorization: `Bearer ${SECRETO}` },
      }),
    );
    expect(respuesta.status).toBe(503);
    expect(llamadas).toBe(0);
  });

  test("ejecuta la sincronización con Bearer válido y devuelve el recibo", async () => {
    const recibidos: { workspaceId: string; origen?: string }[] = [];
    const handler = crearHandlerCronCorte({
      entorno: {
        CRON_SECRET: SECRETO,
        CONTROL_VIVO_AGENTE_WORKSPACE: WORKSPACE_ID,
      },
      sincronizar: async (op) => {
        recibidos.push({ workspaceId: op.workspaceId, origen: op.origen });
        return reciboEjemplo();
      },
    });

    const respuesta = await handler(
      new Request("https://controlvivo.local/api/cron/corte", {
        headers: { authorization: `Bearer ${SECRETO}` },
      }),
    );
    expect(respuesta.status).toBe(200);
    expect(recibidos).toEqual([{ workspaceId: WORKSPACE_ID, origen: "cron" }]);
    const cuerpo = (await respuesta.json()) as {
      ok: boolean;
      recibo: ReciboSincronizacionSecop;
    };
    expect(cuerpo.ok).toBe(true);
    expect(cuerpo.recibo.filasNuevas).toBe(1);
    expect(cuerpo.recibo.filasCambiadas).toBe(1);
    expect(JSON.stringify(cuerpo)).not.toContain(SECRETO);
  });

  test("vercel.json programa /api/cron/corte cada 30 minutos", () => {
    const crons = (
      vercelConfig as { crons?: { path: string; schedule: string }[] }
    ).crons;
    expect(crons).toEqual(
      expect.arrayContaining([
        { path: "/api/cron/corte", schedule: "*/30 * * * *" },
      ]),
    );
  });
});
