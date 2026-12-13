import { describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  construirCabeceras,
  invocarAccion,
  leerLectura,
  urlBaseControlVivo,
} from "../agent/lib/cliente";
import {
  excedioUsoVentana,
  LIMITE_INACTIVIDAD_SESION_MS,
  LIMITE_TOKENS_ENTRADA_VENTANA,
  LIMITE_TOKENS_SALIDA_VENTANA,
  MAX_PASOS_TURNO_INTERACTIVO,
  MAX_PASOS_TURNO_PROGRAMADO,
  manejarInicioTurno,
  manejarSolicitudModelo,
} from "../agent/lib/limites";
import {
  calcularHuellaRubrosCongelados,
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

  test("simular en WhatsApp no guarda autorización ni emite llave", async () => {
    const sim = await ejecutarSimulacion({
      actionId: "agente.nota",
      payload: {},
      estado: crearEstadoInicial(),
      soloLectura: true,
      actualizarEstado: () => {
        throw new Error("escritura de estado");
      },
      http: {
        env: ENV_CON_TOKEN,
        fetchImpl: crearFetchSimulado(() =>
          Response.json({ ok: true, decision: "permitido", alertas: [] }),
        ),
      },
    });
    expect(sim.ok).toBe(true);
    expect(sim.listoParaConfirmar).toBe(false);
    expect(sim.llaveConfirmacion).toBeNull();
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

  test("la llave de ocurrencia se calcula una sola vez al simular y sobrevive el cruce de minuto al confirmar", async () => {
    const momentoSimulacion = new Date("2026-12-12T19:09:59.900Z");
    const momentoConfirmacion = new Date("2026-12-12T19:10:01.000Z");
    let estado: EstadoSesionAgente = {
      ...crearEstadoInicial(),
      ultimoTablero: tableroConCongelado,
      ultimasAlertas: {
        alertas: [],
        ultimaNotaAgente: null,
        consultadoEn: "2026-12-12T19:09:55.000Z",
      },
    };
    const actualizar = (fn: (s: EstadoSesionAgente) => EstadoSesionAgente) => {
      estado = fn(estado);
    };

    const sim = await ejecutarSimulacion({
      actionId: "agente.nota",
      payload: { resumen: "Cruce de ventana", referencias: ["rubro:AGU-01"] },
      estado,
      actualizarEstado: actualizar,
      schedule,
      ahora: momentoSimulacion,
      http: {
        env: ENV_CON_TOKEN,
        fetchImpl: crearFetchSimulado(() =>
          Response.json({ ok: true, decision: "permitido", alertas: [] }),
        ),
      },
    });
    expect(sim.listoParaConfirmar).toBe(true);
    expect(sim.llaveConfirmacion).toBe(
      claveOcurrenciaProgramada(schedule, momentoSimulacion),
    );

    // Al confirmar 1.1s después (ya en 19:10Z), reutiliza la clave de ocurrencia guardada en la simulación
    const conf = await ejecutarConfirmacion({
      actionId: "agente.nota",
      payload: sim.payloadEfectivo as Record<string, unknown>,
      llaveConfirmacion: sim.llaveConfirmacion as string,
      estado,
      actualizarEstado: actualizar,
      schedule,
      ahora: momentoConfirmacion,
      http: {
        env: ENV_CON_TOKEN,
        fetchImpl: crearFetchSimulado(() =>
          Response.json({
            ok: true,
            decision: "permitido",
            eventoId: "ev-cruce",
          }),
        ),
      },
    });
    expect(conf.ok).toBe(true);
    expect(conf.confirmado).toBe(true);
  });

  test("guarda de costo previo al modelo: ronda sin cambios termina con ctx.end y cero llamadas al modelo", async () => {
    const huellaCongelado = calcularHuellaRubrosCongelados(tableroConCongelado);
    const fetchSinCambios = crearFetchSimulado((url) => {
      if (url.includes("/api/lecturas/tablero")) {
        return Response.json(tableroConCongelado);
      }
      return Response.json({
        alertas: [],
        ultimaNotaAgente: {
          eventoId: "ev-previa",
          resumen: "Nota previa",
          referencias: [
            "origen:schedule:ronda-control",
            "cursor:2026-12-12T19:04:00.000Z",
            `estado:${huellaCongelado}`,
          ],
          creadoEn: "2026-12-12T19:04:00.000Z",
        },
        consultadoEn: "2026-12-12T19:14:20.000Z",
      });
    });

    let estado = crearEstadoInicial();
    let endLlamado: string | undefined;
    let llamadasAlModelo = 0;

    const resultadoSinCambios = await manejarInicioTurno({
      schedule,
      actualizarEstado: (fn) => {
        estado = fn(estado);
      },
      control: {
        cancel: () => undefined,
        end: (motivo) => {
          endLlamado = motivo;
        },
      },
      http: { env: ENV_CON_TOKEN, fetchImpl: fetchSinCambios },
    });
    if (resultadoSinCambios.llamaraAlModelo) {
      llamadasAlModelo += 1;
    }

    expect(resultadoSinCambios.llamaraAlModelo).toBe(false);
    expect(endLlamado).toBeDefined();
    expect(llamadasAlModelo).toBe(0);

    // Con alerta operativa nueva posterior al cursor => SÍ permite llamar al modelo y precarga el estado
    const fetchConCambio = crearFetchSimulado((url) => {
      if (url.includes("/api/lecturas/tablero")) {
        return Response.json(tableroConCongelado);
      }
      return Response.json({
        alertas: [
          {
            id: "alerta-nueva",
            codigo: "FACTURA_DUPLICADA",
            nivel: "bloqueo",
            mensaje: "Factura duplicada",
            creadoEn: "2026-12-12T19:10:00.000Z",
          },
        ],
        ultimaNotaAgente: {
          eventoId: "ev-previa",
          resumen: "Nota previa",
          referencias: [`estado:${huellaCongelado}`],
          creadoEn: "2026-12-12T19:04:00.000Z",
        },
        consultadoEn: "2026-12-12T19:14:20.000Z",
      });
    });

    let endConCambio: string | undefined;
    const resultadoConCambio = await manejarInicioTurno({
      schedule,
      actualizarEstado: (fn) => {
        estado = fn(estado);
      },
      control: {
        cancel: () => undefined,
        end: (motivo) => {
          endConCambio = motivo;
        },
      },
      http: { env: ENV_CON_TOKEN, fetchImpl: fetchConCambio },
    });
    expect(resultadoConCambio.llamaraAlModelo).toBe(true);
    expect(endConCambio).toBeUndefined();
    expect(estado.ultimoTablero?.totalComprometidoCop).toBe("500000000");
    expect(estado.ultimasAlertas?.alertas).toHaveLength(1);
  });

  test("límites de pasos por turno y presupuesto de tokens por ventana", () => {
    let estado = crearEstadoInicial();
    const cancelaciones: string[] = [];

    for (let i = 0; i < MAX_PASOS_TURNO_INTERACTIVO; i += 1) {
      const r = manejarSolicitudModelo({
        schedule: undefined,
        estado,
        actualizarEstado: (fn) => {
          estado = fn(estado);
        },
        control: {
          cancel: (m) => cancelaciones.push(m ?? ""),
        },
      });
      expect(r.excedido).toBe(false);
    }
    expect(cancelaciones).toHaveLength(0);

    // El paso MAX + 1 cancela el turno antes de ejecutar el modelo
    const pasoExtra = manejarSolicitudModelo({
      schedule: undefined,
      estado,
      actualizarEstado: (fn) => {
        estado = fn(estado);
      },
      control: {
        cancel: (m) => cancelaciones.push(m ?? ""),
      },
    });
    expect(pasoExtra.excedido).toBe(true);
    expect(cancelaciones).toHaveLength(1);

    // Tope más estricto en rondas programadas
    let estadoRonda = crearEstadoInicial();
    const cancelacionesRonda: string[] = [];
    for (let i = 0; i <= MAX_PASOS_TURNO_PROGRAMADO; i += 1) {
      manejarSolicitudModelo({
        schedule,
        estado: estadoRonda,
        actualizarEstado: (fn) => {
          estadoRonda = fn(estadoRonda);
        },
        control: {
          cancel: (m) => cancelacionesRonda.push(m ?? ""),
        },
      });
    }
    expect(cancelacionesRonda).toHaveLength(1);

    // Presupuesto de tokens por ventana
    expect(
      excedioUsoVentana({
        window: {
          inputTokens: LIMITE_TOKENS_ENTRADA_VENTANA - 1,
          cacheReadTokens: 0,
          outputTokens: LIMITE_TOKENS_SALIDA_VENTANA - 1,
        },
      }),
    ).toBe(false);
    expect(
      excedioUsoVentana({
        window: {
          inputTokens: LIMITE_TOKENS_ENTRADA_VENTANA,
          cacheReadTokens: 0,
          outputTokens: 100,
        },
      }),
    ).toBe(true);
    expect(
      excedioUsoVentana({
        window: {
          inputTokens: 1_000,
          cacheReadTokens: 0,
          outputTokens: LIMITE_TOKENS_SALIDA_VENTANA,
        },
      }),
    ).toBe(true);
  });

  test("invoca approval.request real de confirmar_accion y verifica hooks/límites cuando eve está instalado", async () => {
    let dirEve: string | null = null;
    try {
      dirEve = dirname(fileURLToPath(import.meta.resolve("eve/package.json")));
    } catch {
      dirEve = null;
    }
    if (!dirEve) {
      if (process.env.CI) {
        throw new Error(
          "Dependencia 'eve' ausente en el workspace durante CI; las pruebas de integración no pueden omitirse.",
        );
      }
      return;
    }

    const { herramientaConfirmarAccion: confirmarTool } = await import(
      "../agent/tools/confirmar_accion"
    );
    const { default: agenteDef } = await import("../agent/agent");
    const { default: hookDef } = await import(
      "../agent/hooks/guarda-y-limites"
    );

    const approval = confirmarTool.approval as {
      request: (ctx: unknown) => unknown;
    };
    expect(typeof approval?.request).toBe("function");

    expect(
      approval.request({
        session: { schedule: undefined },
        toolInput: { actionId: "agente.nota" },
      }),
    ).toBe("user-approval");

    expect(
      approval.request({
        session: { schedule },
        toolInput: { actionId: "agente.nota" },
      }),
    ).toBe("approved");

    const denegada = approval.request({
      session: { schedule },
      toolInput: { actionId: "sistema.ping" },
    }) as { type?: string };
    expect(denegada?.type).toBe("denied");

    expect(agenteDef.limits?.sessionTimeoutMs).toBe(
      LIMITE_INACTIVIDAD_SESION_MS,
    );
    expect(typeof agenteDef.limits?.sessionUsage).toBe("function");
    expect(typeof hookDef.events["turn.started"]).toBe("function");
    expect(typeof hookDef.events["model.requested"]).toBe("function");
    expect(typeof hookDef.events["turn.settled"]).toBe("function");

    // Ejercer el handler registrado `turn.started` directamente (no una copia de su lógica)
    const containerMod = (await import(
      resolve(dirEve, "dist/src/context/container.js")
    )) as {
      ContextContainer: new () => unknown;
      contextStorage: { run: <T>(ctx: unknown, fn: () => T) => T };
    };

    const huellaCongelado = calcularHuellaRubrosCongelados(tableroConCongelado);
    const fetchOriginal = globalThis.fetch;
    const tokenAnterior = process.env.CONTROL_VIVO_AGENTE_TOKEN;
    const urlAnterior = process.env.CONTROL_VIVO_URL;
    const tokenEfimero = randomBytes(24).toString("hex");

    const endsRegistrados: string[] = [];
    const cancelsRegistrados: string[] = [];

    try {
      process.env.CONTROL_VIVO_AGENTE_TOKEN = tokenEfimero;
      process.env.CONTROL_VIVO_URL = "http://control-vivo.local";
      globalThis.fetch = crearFetchSimulado((url) => {
        if (url.includes("/api/lecturas/tablero")) {
          return Response.json(tableroConCongelado);
        }
        return Response.json({
          alertas: [],
          ultimaNotaAgente: {
            eventoId: "ev-hook-previa",
            resumen: "Nota previa",
            referencias: [`estado:${huellaCongelado}`],
            creadoEn: "2026-12-12T19:04:00.000Z",
          },
          consultadoEn: "2026-12-12T19:14:20.000Z",
        });
      });

      const ctxHook = {
        session: { schedule, auth: { current: null } },
        end(motivo?: string) {
          endsRegistrados.push(motivo ?? "");
        },
        cancel(motivo?: string) {
          cancelsRegistrados.push(motivo ?? "");
        },
      };

      const onTurnStarted = hookDef.events["turn.started"] as (
        event: unknown,
        ctx: unknown,
      ) => Promise<void>;
      const onModelRequested = hookDef.events["model.requested"] as (
        event: unknown,
        ctx: unknown,
      ) => void;

      await containerMod.contextStorage.run(
        new containerMod.ContextContainer(),
        async () => {
          await onTurnStarted({}, ctxHook);
          expect(endsRegistrados).toHaveLength(1);
          expect(cancelsRegistrados).toHaveLength(0);

          // Ejercer también el handler registrado `model.requested` hasta superar el tope de pasos
          for (let i = 0; i <= MAX_PASOS_TURNO_PROGRAMADO; i += 1) {
            onModelRequested({}, ctxHook);
          }
          expect(cancelsRegistrados).toHaveLength(1);
        },
      );
    } finally {
      globalThis.fetch = fetchOriginal;
      if (tokenAnterior === undefined) {
        delete process.env.CONTROL_VIVO_AGENTE_TOKEN;
      } else {
        process.env.CONTROL_VIVO_AGENTE_TOKEN = tokenAnterior;
      }
      if (urlAnterior === undefined) {
        delete process.env.CONTROL_VIVO_URL;
      } else {
        process.env.CONTROL_VIVO_URL = urlAnterior;
      }
    }
  });
});
