import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  construirCabeceras,
  invocarAccion,
  leerLectura,
  urlBaseControlVivo,
} from "../agent/lib/cliente";
import {
  claveOcurrenciaProgramada,
  crearEstadoInicial,
  type EstadoSesionAgente,
  ejecutarConfirmacion,
  ejecutarSimulacion,
  evaluarAprobacionConfirmacion,
  evaluarCambioRonda,
  huellaAccion,
  type SnapshotAlertas,
  type SnapshotTablero,
} from "../agent/lib/simulacion";

const TOKEN_PRUEBA = ["tok", "agente", "control", "vivo", "demo"].join("-");
const ENV_CON_TOKEN = {
  CONTROL_VIVO_URL: "http://control-vivo.local",
  CONTROL_VIVO_AGENTE_TOKEN: TOKEN_PRUEBA,
};

function llavePrueba(sufijo: string): string {
  return ["prueba", sufijo].join("-");
}

function crearFetchSimulado(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init)) as typeof fetch;
}

describe("identidad y cliente HTTP del agente (hallazgo 1)", () => {
  test("envía únicamente Authorization: Bearer sin cabeceras de rol ni workspace", () => {
    const res = construirCabeceras(ENV_CON_TOKEN, true);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.cabeceras.authorization).toBe(`Bearer ${TOKEN_PRUEBA}`);
      expect(res.cabeceras["x-demo-rol"]).toBeUndefined();
      expect(res.cabeceras["x-workspace-id"]).toBeUndefined();
      expect(res.cabeceras["x-service-agent-token"]).toBeUndefined();
      expect(Object.keys(res.cabeceras).sort()).toEqual([
        "accept",
        "authorization",
        "content-type",
      ]);
    }
  });

  test("falla con CONFIGURACION_FALTANTE si falta CONTROL_VIVO_AGENTE_TOKEN y no llama a fetch", async () => {
    let llamadas = 0;
    const fetchMock = crearFetchSimulado(() => {
      llamadas += 1;
      return Response.json({});
    });

    const lectura = await leerLectura("/api/lecturas/tablero", undefined, {
      env: {},
      fetchImpl: fetchMock,
    });
    expect(lectura.ok).toBe(false);
    expect(lectura.error?.codigo).toBe("CONFIGURACION_FALTANTE");

    const accion = await invocarAccion(
      {
        actionId: "agente.nota",
        payload: { resumen: "hola", referencias: [] },
        mode: "simulate",
        idempotencyKey: llavePrueba("sin-token"),
      },
      { env: {}, fetchImpl: fetchMock },
    );
    expect(accion.ok).toBe(false);
    expect(accion.error?.codigo).toBe("CONFIGURACION_FALTANTE");
    expect(llamadas).toBe(0);
  });

  test("nunca expone el valor del token en errores de red ni del servidor", async () => {
    const fetchConFuga = crearFetchSimulado(() => {
      throw new Error(`Fallo de red con ${TOKEN_PRUEBA}`);
    });
    const res = await leerLectura("/api/lecturas/tablero", undefined, {
      env: ENV_CON_TOKEN,
      fetchImpl: fetchConFuga,
    });
    expect(res.ok).toBe(false);
    expect(JSON.stringify(res)).not.toContain(TOKEN_PRUEBA);
  });

  test("normaliza CONTROL_VIVO_URL quitando barras finales", () => {
    expect(
      urlBaseControlVivo({
        CONTROL_VIVO_URL: "https://control-vivo.example.com///",
      }),
    ).toBe("https://control-vivo.example.com");
    expect(urlBaseControlVivo({})).toBe("http://127.0.0.1:3000");
  });
});

describe("simulación, llave única generada en código y anti-replay (hallazgos 2, 8 y 9)", () => {
  test("confirmar sin simulación previa falla sin tocar la API", async () => {
    let llamadas = 0;
    const estado = crearEstadoInicial();
    const res = await ejecutarConfirmacion({
      actionId: "agente.nota",
      payload: { resumen: "sin simular", referencias: [] },
      llaveConfirmacion: "agt-inventada-por-el-modelo",
      estado,
      actualizarEstado: () => undefined,
      http: {
        env: ENV_CON_TOKEN,
        fetchImpl: crearFetchSimulado(() => {
          llamadas += 1;
          return Response.json({ ok: true });
        }),
      },
    });
    expect(res.ok).toBe(false);
    expect(res.error?.codigo).toBe("SIMULACION_REQUERIDA");
    expect(llamadas).toBe(0);
  });

  test("solo permite confirmar decisiones permitido y revision; bloqueado no genera llave", async () => {
    let estado: EstadoSesionAgente = crearEstadoInicial();
    const actualizar = (fn: (s: EstadoSesionAgente) => EstadoSesionAgente) => {
      estado = fn(estado);
    };

    const bloqueada = await ejecutarSimulacion({
      actionId: "sistema.ping",
      payload: { nota: "bloqueo" },
      estado,
      actualizarEstado: actualizar,
      http: {
        env: ENV_CON_TOKEN,
        fetchImpl: crearFetchSimulado(() =>
          Response.json(
            { ok: false, decision: "bloqueado", alertas: [] },
            { status: 409 },
          ),
        ),
      },
    });
    expect(bloqueada.listoParaConfirmar).toBe(false);
    expect(bloqueada.llaveConfirmacion).toBeNull();

    const enRevision = await ejecutarSimulacion({
      actionId: "sistema.ping",
      payload: { nota: "en-revision" },
      estado,
      actualizarEstado: actualizar,
      http: {
        env: ENV_CON_TOKEN,
        fetchImpl: crearFetchSimulado((_url, init) => {
          const body = JSON.parse(String(init?.body)) as {
            idempotencyKey: string;
          };
          expect(body.idempotencyKey.length).toBeGreaterThanOrEqual(8);
          return Response.json({
            ok: true,
            decision: "revision",
            alertas: [{ nivel: "revision", codigo: "REVISAR" }],
          });
        }),
      },
    });
    expect(enRevision.listoParaConfirmar).toBe(true);
    expect(enRevision.llaveConfirmacion).not.toBeNull();
    expect((enRevision.llaveConfirmacion ?? "").length).toBeGreaterThanOrEqual(
      8,
    );
  });

  test("confirma una sola vez, rechaza payload alterado, rechaza replay tras commit y admite reintento solo en error transitorio", async () => {
    let estado: EstadoSesionAgente = crearEstadoInicial();
    const actualizar = (fn: (s: EstadoSesionAgente) => EstadoSesionAgente) => {
      estado = fn(estado);
    };

    const payload = { resumen: "Nota operativa", referencias: ["alerta:1"] };
    const sim = await ejecutarSimulacion({
      actionId: "agente.nota",
      payload,
      estado,
      actualizarEstado: actualizar,
      http: {
        env: ENV_CON_TOKEN,
        fetchImpl: crearFetchSimulado(() =>
          Response.json({ ok: true, decision: "permitido", alertas: [] }),
        ),
      },
    });
    expect(sim.listoParaConfirmar).toBe(true);
    const llave = sim.llaveConfirmacion as string;

    // 1. Payload alterado con la misma llave => rechazado sin llamada HTTP
    let llamadasCommit = 0;
    const alterado = await ejecutarConfirmacion({
      actionId: "agente.nota",
      payload: { resumen: "Nota alterada", referencias: ["alerta:1"] },
      llaveConfirmacion: llave,
      estado,
      actualizarEstado: actualizar,
      http: {
        env: ENV_CON_TOKEN,
        fetchImpl: crearFetchSimulado(() => {
          llamadasCommit += 1;
          return Response.json({ ok: true });
        }),
      },
    });
    expect(alterado.ok).toBe(false);
    expect(alterado.error?.codigo).toBe("PAYLOAD_NO_COINCIDE");
    expect(llamadasCommit).toBe(0);

    // 2. Fallo transitorio 503 => permite reintento del MISMO payload con la MISMA llave
    const falloTransitorio = await ejecutarConfirmacion({
      actionId: "agente.nota",
      payload,
      llaveConfirmacion: llave,
      estado,
      actualizarEstado: actualizar,
      http: {
        env: ENV_CON_TOKEN,
        fetchImpl: crearFetchSimulado(() => {
          llamadasCommit += 1;
          return Response.json(
            { error: { codigo: "TEMPORAL", mensaje: "Reintenta" } },
            { status: 503 },
          );
        }),
      },
    });
    expect(falloTransitorio.ok).toBe(false);
    expect(llamadasCommit).toBe(1);

    // 3. Reintento del mismo payload (incluso con distinto orden de llaves) => confirma y CONSUME la autorización
    const confirmado = await ejecutarConfirmacion({
      actionId: "agente.nota",
      payload: { referencias: ["alerta:1"], resumen: "Nota operativa" },
      llaveConfirmacion: llave,
      estado,
      actualizarEstado: actualizar,
      http: {
        env: ENV_CON_TOKEN,
        fetchImpl: crearFetchSimulado((_url, init) => {
          llamadasCommit += 1;
          const body = JSON.parse(String(init?.body)) as {
            idempotencyKey: string;
            mode: string;
          };
          expect(body.mode).toBe("commit");
          expect(body.idempotencyKey).toBe(llave);
          return Response.json({
            ok: true,
            decision: "permitido",
            eventoId: "ev-1",
          });
        }),
      },
    });
    expect(confirmado.ok).toBe(true);
    expect(confirmado.confirmado).toBe(true);
    expect(llamadasCommit).toBe(2);

    // 4. Replay de la misma llave después de confirmada => AUTORIZACION_CONSUMIDA sin tocar la API
    const replay = await ejecutarConfirmacion({
      actionId: "agente.nota",
      payload,
      llaveConfirmacion: llave,
      estado,
      actualizarEstado: actualizar,
      http: {
        env: ENV_CON_TOKEN,
        fetchImpl: crearFetchSimulado(() => {
          llamadasCommit += 1;
          return Response.json({ ok: true });
        }),
      },
    });
    expect(replay.ok).toBe(false);
    expect(replay.error?.codigo).toBe("AUTORIZACION_CONSUMIDA");
    expect(llamadasCommit).toBe(2);
  });
});

describe("ronda programada, cursor sin tabla y control de ruido (hallazgos 3, 4 y 9)", () => {
  const schedule = { definition: "ronda-control" };
  const ahora = new Date("2026-12-12T19:14:30.000Z");

  const tableroConCongelado: SnapshotTablero = {
    totalComprometidoCop: "500000000",
    rubros: [
      {
        rubroId: "rubro-1",
        codigo: "AGU-01",
        congelado: true,
        sinRespaldoCop: "25000000",
      },
    ],
    alertasAbiertas: 1,
    actualizadoEn: "2026-12-12T19:14:00.000Z",
  };

  test("la política de aprobación exige aprobación humana en interactivo y bloquea acciones distintas a agente.nota en ronda", () => {
    expect(
      evaluarAprobacionConfirmacion({
        schedule: undefined,
        toolInput: { actionId: "agente.nota" },
      }),
    ).toBe("user-approval");

    expect(
      evaluarAprobacionConfirmacion({
        schedule,
        toolInput: { actionId: "agente.nota" },
      }),
    ).toBe("approved");

    const denegada = evaluarAprobacionConfirmacion({
      schedule,
      toolInput: { actionId: "sistema.ping" },
    });
    expect(typeof denegada).toBe("object");
    if (typeof denegada === "object") {
      expect(denegada.type).toBe("denied");
    }
  });

  test("una ronda programada fija origen, deriva llave por ocurrencia, limita a 1 nota y evita spam en rubros congelados sin cambio", async () => {
    let estado: EstadoSesionAgente = {
      ...crearEstadoInicial(),
      ultimoTablero: tableroConCongelado,
      ultimasAlertas: {
        alertas: [],
        ultimaNotaAgente: null,
        consultadoEn: "2026-12-12T19:14:20.000Z",
      },
    };
    const actualizar = (fn: (s: EstadoSesionAgente) => EstadoSesionAgente) => {
      estado = fn(estado);
    };

    // Acción distinta a agente.nota bloqueada en código
    const noNota = await ejecutarSimulacion({
      actionId: "sistema.ping",
      payload: { nota: "intento" },
      estado,
      actualizarEstado: actualizar,
      schedule,
      ahora,
      http: { env: ENV_CON_TOKEN },
    });
    expect(noNota.ok).toBe(false);
    expect(noNota.error?.codigo).toBe("ACCION_NO_PERMITIDA_EN_RONDA");

    // Resumen demasiado largo rechazado en código
    const larga = await ejecutarSimulacion({
      actionId: "agente.nota",
      payload: { resumen: "a".repeat(501), referencias: [] },
      estado,
      actualizarEstado: actualizar,
      schedule,
      ahora,
      http: { env: ENV_CON_TOKEN },
    });
    expect(larga.ok).toBe(false);
    expect(larga.error?.codigo).toBe("RESUMEN_DEMASIADO_LARGO");

    // Primera ronda con rubro congelado => fija origen programado y llave por ocurrencia
    const sim = await ejecutarSimulacion({
      actionId: "agente.nota",
      payload: {
        resumen: "Rubro AGU-01 congelado con 25000000 COP sin respaldo.",
        referencias: ["origen:forjado-por-modelo", "rubro:AGU-01"],
      },
      estado,
      actualizarEstado: actualizar,
      schedule,
      ahora,
      http: {
        env: ENV_CON_TOKEN,
        fetchImpl: crearFetchSimulado(() =>
          Response.json({ ok: true, decision: "permitido", alertas: [] }),
        ),
      },
    });
    expect(sim.listoParaConfirmar).toBe(true);
    expect(sim.llaveConfirmacion).toBe(
      claveOcurrenciaProgramada(schedule, ahora),
    );
    const payloadEfectivo = sim.payloadEfectivo as {
      resumen: string;
      referencias: string[];
    };
    expect(payloadEfectivo.referencias[0]).toBe(
      "origen:schedule:ronda-control",
    );
    expect(payloadEfectivo.referencias).not.toContain(
      "origen:forjado-por-modelo",
    );
    expect(
      payloadEfectivo.referencias.some((r) => r.startsWith("estado:")),
    ).toBe(true);

    const conf = await ejecutarConfirmacion({
      actionId: "agente.nota",
      payload: payloadEfectivo,
      llaveConfirmacion: sim.llaveConfirmacion as string,
      estado,
      actualizarEstado: actualizar,
      schedule,
      ahora,
      http: {
        env: ENV_CON_TOKEN,
        fetchImpl: crearFetchSimulado(() =>
          Response.json({ ok: true, decision: "permitido", eventoId: "ev-r1" }),
        ),
      },
    });
    expect(conf.ok).toBe(true);

    // Segunda nota en la MISMA ocurrencia => bloqueada en código
    const segunda = await ejecutarSimulacion({
      actionId: "agente.nota",
      payload: { resumen: "Segunda nota", referencias: [] },
      estado,
      actualizarEstado: actualizar,
      schedule,
      ahora,
      http: { env: ENV_CON_TOKEN },
    });
    expect(segunda.ok).toBe(false);
    expect(segunda.error?.codigo).toBe("LIMITE_RONDA_ALCANZADO");

    // Siguiente ronda 10 minutos después: mismo rubro congelado sin cambios y solo una alerta AGENTE_NOTA => SIN CAMBIOS
    const alertasRondaSiguiente: SnapshotAlertas = {
      alertas: [
        {
          id: "alerta-nota-propia",
          codigo: "AGENTE_NOTA",
          nivel: "aviso",
          mensaje: payloadEfectivo.resumen,
          creadoEn: "2026-12-12T19:14:35.000Z",
        },
      ],
      ultimaNotaAgente: {
        eventoId: "ev-r1",
        resumen: payloadEfectivo.resumen,
        referencias: payloadEfectivo.referencias,
        creadoEn: "2026-12-12T19:14:35.000Z",
      },
      consultadoEn: "2026-12-12T19:24:30.000Z",
    };

    const sinCambios = evaluarCambioRonda(
      tableroConCongelado,
      alertasRondaSiguiente,
    );
    expect(sinCambios.cambioDetectado).toBe(false);

    // Ronda retrasada 45 minutos: alerta operativa creada hace 25 minutos (> cursor) SÍ se detecta
    const alertasRondaRetrasada: SnapshotAlertas = {
      alertas: [
        {
          id: "alerta-nueva-operativa",
          codigo: "FACTURA_DUPLICADA",
          nivel: "bloqueo",
          mensaje: "Factura duplicada",
          creadoEn: "2026-12-12T19:35:00.000Z",
        },
      ],
      ultimaNotaAgente: alertasRondaSiguiente.ultimaNotaAgente,
      consultadoEn: "2026-12-12T20:00:00.000Z",
    };
    const conCambioRetrasado = evaluarCambioRonda(
      tableroConCongelado,
      alertasRondaRetrasada,
    );
    expect(conCambioRetrasado.cambioDetectado).toBe(true);
    expect(conCambioRetrasado.alertasNuevas).toHaveLength(1);
    expect(huellaAccion("agente.nota", payloadEfectivo)).toBeTruthy();
  });

  test("confirmar_accion.ts conecta la política de aprobación y la guarda de simulación (hallazgo 9)", () => {
    const rutaTool = resolve(
      import.meta.dir,
      "../agent/tools/confirmar_accion.ts",
    );
    const fuente = readFileSync(rutaTool, "utf8");
    expect(fuente).toContain("approval:");
    expect(fuente).toContain("evaluarAprobacionConfirmacion");
    expect(fuente).toContain("ejecutarConfirmacion");
  });
});
