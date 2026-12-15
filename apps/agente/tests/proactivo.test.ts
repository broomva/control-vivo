import { afterEach, describe, expect, test } from "bun:test";
import { randomBytes, randomUUID } from "node:crypto";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { evaluarGuardaSalida } from "../../web/lib/agente/guarda-salida";
import { AVISO_CASO } from "../../web/lib/casos-control";
import {
  avisosProactivosActivos,
  construirMensajeProactivo,
  ejecutarAvisosProactivos as despachar,
  extraerMontoAlertaCop,
  limiteProactivoPorHora,
  MAX_AVISOS_PROACTIVOS_POR_HORA_DEFECTO,
  recuperarVentanas,
  reiniciarCerrojoEstadoProactivo,
  seleccionarAlertasMateriales,
} from "../agent/lib/proactivo";
import { construirResumenNotaRonda, ejecutarRonda } from "../agent/lib/ronda";
import type {
  EvaluacionCambioRonda,
  SnapshotAlertas,
  SnapshotTablero,
} from "../agent/lib/simulacion";
import {
  hashDestinatario,
  VENTANA_SERVICIO_WA_MS,
} from "../agent/lib/whatsapp";

// En estas pruebas de transporte se asume un seguimiento vigente por cada tema autorizado.
function ejecutarAvisosProactivos(p: Parameters<typeof despachar>[0]) {
  return despachar({
    ...p,
    retomarPersonal: async (_hash, _rol, autorizadas) => autorizadas,
  });
}
const URL_BASE_PUBLICA = "https://controlvivo.example";
const CLAVE_HASH = randomBytes(16).toString("hex");
const TOKEN_AGENTE = randomBytes(24).toString("hex");
const CLAVE_KAPSO = randomBytes(16).toString("hex");

const TEL_FUNCIONARIO_A = "573001112233";
const TEL_FUNCIONARIO_B = "573004445566";
const TEL_NO_REGISTRADO = "573009998877";

function exigirHash(tel: string): string {
  const h = hashDestinatario(tel, CLAVE_HASH);
  if (!h) throw new Error("Hash inválido en prueba");
  return h;
}

const HASH_FUNCIONARIO_A = exigirHash(TEL_FUNCIONARIO_A);
const HASH_FUNCIONARIO_B = exigirHash(TEL_FUNCIONARIO_B);
const HASH_NO_REGISTRADO = exigirHash(TEL_NO_REGISTRADO);

const dirsTemporales: string[] = [];

function crearArchivoEstadoTemporal(): string {
  const dir = mkdtempSync(join(tmpdir(), "cv-proactivo-test-"));
  dirsTemporales.push(dir);
  return join(dir, "estado.json");
}

afterEach(() => {
  ventanas.length = 0;
  reiniciarCerrojoEstadoProactivo();
  while (dirsTemporales.length > 0) {
    const dir = dirsTemporales.pop();
    if (dir) {
      try {
        chmodSync(dir, 0o700);
      } catch {}
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

const workspaceId = randomUUID();
const ventanas: { hash: string; ultimoEntranteMs: number }[] = [];
function conVentanas(resto?: typeof fetch) {
  return (async (url: RequestInfo | URL, init?: RequestInit) => {
    if (new URL(String(url)).pathname === "/api/agente/ventanas")
      return Response.json({ workspaceId, ventanas });
    if (!resto) throw new Error("Ruta inesperada");
    return resto(url, init);
  }) as typeof fetch;
}
function envProactivo(
  extra: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    CONTROL_VIVO_URL: "http://control-vivo.local",
    CONTROL_VIVO_URL_PUBLICA: URL_BASE_PUBLICA,
    CONTROL_VIVO_AGENTE_TOKEN: TOKEN_AGENTE,
    CONTROL_VIVO_WA_HASH_KEY: CLAVE_HASH,
    CONTROL_VIVO_AGENTE_WORKSPACE: workspaceId,
    CONTROL_VIVO_WA_DESTINOS: [
      TEL_FUNCIONARIO_A,
      TEL_FUNCIONARIO_B,
      TEL_NO_REGISTRADO,
    ].join(","),
    CONTROL_VIVO_WA_FUNCIONARIOS: `${HASH_FUNCIONARIO_A}:coordinador,${HASH_FUNCIONARIO_B}:auditor`,
    CONTROL_VIVO_AVISOS_PROACTIVOS: "1",
    KAPSO_API_KEY: CLAVE_KAPSO,
    KAPSO_PHONE_NUMBER_ID: "pnid_proactivo_prueba",
    KAPSO_API_BASE_URL: "https://kapso.local",
    CONTROL_VIVO_PROACTIVO_ESTADO_ARCHIVO: crearArchivoEstadoTemporal(),
    ...extra,
  };
}

describe("notas de ronda con sustancia (ronda.ts)", () => {
  test("sin cambios describe qué se revisó y desde qué hora (HH:MM en Bogotá) sin 'Sin cambios operativos'", () => {
    const resumen = construirResumenNotaRonda({
      hayCambio: false,
      alertasAbiertas: 4,
      contratosRevisados: 12,
      desdeIso: "2026-12-13T19:30:00.000Z", // 14:30 America/Bogota
      alertasNuevas: [],
      alertasResueltas: 0,
      facturasNuevas: 0,
      pagosNuevos: 0,
      mayorMonto: null,
      rubrosCongelados: 0,
      detallesVerificacion: [],
    });

    expect(resumen).toBe(
      "Revisé 4 alertas abiertas y 12 contratos; sin novedades desde las 14:30.",
    );
    expect(resumen).not.toContain("Sin cambios operativos");
    expect(resumen).not.toContain("—");
    expect(resumen.length).toBeLessThanOrEqual(500);
  });

  test("con cambios lista alertas nuevas por código con conteos, resueltas, facturas/pagos nuevos y mayor monto con referencia de contrato", () => {
    const resumen = construirResumenNotaRonda({
      hayCambio: true,
      alertasAbiertas: 6,
      contratosRevisados: 14,
      desdeIso: "2026-12-13T19:00:00.000Z",
      alertasNuevas: [
        {
          id: "al-1",
          codigo: "CUPO_EXCEDIDO",
          nivel: "bloqueo",
          mensaje: "Tope excedido",
          creadoEn: "2026-12-13T19:05:00.000Z",
        },
        {
          id: "al-2",
          codigo: "CUPO_EXCEDIDO",
          nivel: "bloqueo",
          mensaje: "Tope excedido 2",
          creadoEn: "2026-12-13T19:06:00.000Z",
        },
        {
          id: "al-3",
          codigo: "FACTURA_DUPLICADA",
          nivel: "bloqueo",
          mensaje: "Factura duplicada",
          creadoEn: "2026-12-13T19:07:00.000Z",
        },
      ],
      alertasResueltas: 2,
      facturasNuevas: 3,
      pagosNuevos: 1,
      mayorMonto: {
        montoCop: "85000000",
        referencia: "CO1.PCCNTR.9826578",
      },
      rubrosCongelados: 1,
      detallesVerificacion: ["RUES 2026-12-13: matrícula activa."],
    });

    expect(resumen).toContain("Alertas nuevas: 3");
    expect(resumen).toContain("CUPO_EXCEDIDO: 2");
    expect(resumen).toContain("FACTURA_DUPLICADA: 1");
    expect(resumen).toContain("Resueltas: 2");
    expect(resumen).toContain("Facturas nuevas: 3");
    expect(resumen).toContain("Pagos nuevos: 1");
    expect(resumen).toContain("$ 85.000.000");
    expect(resumen).toContain("CO1.PCCNTR.9826578");
    expect(resumen).not.toContain("Cambios detectados.");
    expect(resumen).not.toContain("—");
    expect(resumen.length).toBeLessThanOrEqual(500);
  });

  test("respeta siempre el presupuesto de 500 caracteres incluso con muchos códigos y verificaciones", () => {
    const alertasNuevas = Array.from({ length: 18 }, (_, i) => ({
      id: `al-${i}`,
      codigo: `CODIGO_ALERTA_EXTENSO_${i}`,
      nivel: "revision",
      mensaje: "Alerta",
      creadoEn: "2026-12-13T19:05:00.000Z",
    }));
    const resumen = construirResumenNotaRonda({
      hayCambio: true,
      alertasAbiertas: 18,
      contratosRevisados: 40,
      desdeIso: "2026-12-13T19:00:00.000Z",
      alertasNuevas,
      alertasResueltas: 5,
      facturasNuevas: 9,
      pagosNuevos: 4,
      mayorMonto: {
        montoCop: "145000000",
        referencia: "CO1.PCCNTR.9826578",
      },
      rubrosCongelados: 3,
      detallesVerificacion: [
        "RUES 2026-12-13: matrícula activa.",
        "SECOP 2026-12-13: 0 sanciones.",
        "Procuraduría 2026-12-13: sin registros.",
      ],
    });

    expect(resumen.length).toBeLessThanOrEqual(500);
    expect(resumen).not.toContain("—");
  });

  test("ejecutarRonda lee pendientes y alertas resueltas y produce la nota con sustancia", async () => {
    const notasConfirmadas: Array<{ resumen: string; referencias: string[] }> =
      [];
    const alertaId = randomUUID();
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/lecturas/pendientes") {
        return Response.json({
          asignacionesAbiertas: [
            {
              id: "asig-101",
              concepto: "Suministro agua potable",
              montoCop: "120000000",
              pagadoCop: "0",
              estado: "contratada",
              creadoEn: "2026-12-13T19:02:00.000Z",
            },
          ],
          facturasPendientes: [
            {
              id: "fac-1",
              asignacionId: "asig-101",
              numero: "FE-901",
              montoCop: "120000000",
              estado: "en_revision",
              creadoEn: "2026-12-13T19:04:00.000Z",
            },
          ],
          totales: { asignacionesAbiertas: 5, facturasPendientes: 1 },
        });
      }
      if (
        url.pathname === "/api/lecturas/alertas" &&
        url.searchParams.get("estado") === "resuelta"
      ) {
        return Response.json({
          estado: "resuelta",
          total: 4,
          alertas: [],
        });
      }
      if (url.pathname === "/api/agente/ronda") {
        return Response.json({ activo: true, candidatos: [], cupos: {} });
      }
      if (url.pathname === "/api/actions/agente.nota") {
        const body = JSON.parse(String(init?.body)) as {
          mode: string;
          payload: { resumen: string; referencias: string[] };
        };
        if (body.mode === "commit") {
          notasConfirmadas.push(body.payload);
        }
        return Response.json({
          ok: true,
          decision: "permitido",
          alertas: [],
        });
      }
      throw new Error(`Ruta inesperada: ${url.toString()}`);
    }) as typeof fetch;

    const tablero: SnapshotTablero = {
      totalComprometidoCop: "500000000",
      rubros: [],
      alertasAbiertas: 2,
      actualizadoEn: "2026-12-13T19:10:00.000Z",
    };
    const alertas: SnapshotAlertas = {
      alertas: [
        {
          id: alertaId,
          codigo: "SOBREPRECIO",
          nivel: "bloqueo",
          mensaje: "Precio por encima de banda",
          creadoEn: "2026-12-13T19:05:00.000Z",
          actionId: "factura.registrar",
          datos: {
            montoCop: "120000000",
            contrato: "CO1.PCCNTR.554433",
            facturaId: "fac-1",
          },
        } as SnapshotAlertas["alertas"][number],
      ],
      ultimaNotaAgente: {
        eventoId: "ev-prev",
        resumen: "Ronda previa",
        referencias: ["resueltas:2", "estado:abc"],
        creadoEn: "2026-12-13T19:00:00.000Z",
      },
      consultadoEn: "2026-12-13T19:10:00.000Z",
    };
    const cambio: EvaluacionCambioRonda = {
      cambioDetectado: true,
      cursorAnterior: "2026-12-13T19:00:00.000Z",
      cursorActual: "2026-12-13T19:10:00.000Z",
      huellaEstadoAnterior: "abc",
      huellaEstadoActual: "abc",
      alertasNuevas: alertas.alertas,
      rubrosCongelados: [],
    };

    const resultado = await ejecutarRonda(
      { definition: "ronda-control", occurrenceId: "2026-12-13T19:10:00.000Z" },
      { tablero, alertas, cambio },
      {
        env: {
          CONTROL_VIVO_URL: "http://control-vivo.local",
          CONTROL_VIVO_AGENTE_TOKEN: TOKEN_AGENTE,
        },
        fetchImpl,
      },
    );

    expect(resultado).toBe("Ronda registrada.");
    expect(notasConfirmadas).toHaveLength(1);
    const nota = notasConfirmadas[0];
    expect(nota.resumen).toContain("Alertas nuevas: 1 (SOBREPRECIO: 1)");
    expect(nota.resumen).toContain("Resueltas: 2");
    expect(nota.resumen).toContain("Facturas nuevas: 1");
    expect(nota.resumen).toContain("$ 120.000.000");
    expect(nota.resumen).toContain("CO1.PCCNTR.554433");
    expect(nota.referencias).toContain("resueltas:4");
    expect(nota.resumen.length).toBeLessThanOrEqual(500);
  });
});

describe("avisos proactivos por WhatsApp (proactivo.ts)", () => {
  test("feature flag CONTROL_VIVO_AVISOS_PROACTIVOS permanece apagado salvo valor exacto '1'", () => {
    expect(avisosProactivosActivos({})).toBe(false);
    expect(
      avisosProactivosActivos({ CONTROL_VIVO_AVISOS_PROACTIVOS: "0" }),
    ).toBe(false);
    expect(
      avisosProactivosActivos({ CONTROL_VIVO_AVISOS_PROACTIVOS: "true" }),
    ).toBe(false);
    expect(
      avisosProactivosActivos({ CONTROL_VIVO_AVISOS_PROACTIVOS: "1" }),
    ).toBe(true);
  });

  test("selecciona solo alertas materiales: severidad más alta ('bloqueo') o monto >= umbral", () => {
    const alertas = [
      {
        id: "al-aviso-bajo",
        codigo: "SIN_REFERENCIA_PRECIO",
        nivel: "aviso",
        mensaje: "Sin referencia",
        creadoEn: "2026-12-13T19:01:00.000Z",
        datos: { montoCop: "5000000" },
      },
      {
        id: "al-rev-bajo",
        codigo: "PROVEEDOR_ATIPICO",
        nivel: "revision",
        mensaje: "Proveedor atípico",
        creadoEn: "2026-12-13T19:02:00.000Z",
        datos: { montoCop: "20000000" },
      },
      {
        id: "al-rev-alto",
        codigo: "PROVEEDOR_ATIPICO",
        nivel: "revision",
        mensaje: "Proveedor atípico alto",
        creadoEn: "2026-12-13T19:03:00.000Z",
        datos: { montoCop: "75000000", contrato: "CO1.PCCNTR.778899" },
      },
      {
        id: "al-bloqueo-sin-monto",
        codigo: "FACTURA_DUPLICADA",
        nivel: "bloqueo",
        mensaje: "Factura duplicada",
        creadoEn: "2026-12-13T19:04:00.000Z",
        datos: {},
      },
    ];

    expect(extraerMontoAlertaCop(alertas[2])).toBe(75_000_000n);

    const seleccionadas = seleccionarAlertasMateriales(alertas, {
      CONTROL_VIVO_AVISO_UMBRAL_COP: "50000000",
    });

    expect(seleccionadas.map((s) => s.alerta.id)).toEqual([
      "al-bloqueo-sin-monto",
      "al-rev-alto",
    ]);
  });

  test("ventana abierta de 24h solo devuelve funcionarios registrados y dentro de las 24 horas", async () => {
    const ahoraMs = Date.now();
    const env = envProactivo();

    // Funcionario A: dentro de ventana (hace 2 horas)
    ventanas.push({
      hash: HASH_FUNCIONARIO_A,
      ultimoEntranteMs: ahoraMs - 2 * 60 * 60 * 1000,
    });
    // Funcionario B: fuera de ventana (hace 25 horas)
    ventanas.push({
      hash: HASH_FUNCIONARIO_B,
      ultimoEntranteMs: ahoraMs - (VENTANA_SERVICIO_WA_MS + 60 * 60 * 1000),
    });
    // Teléfono no registrado en CONTROL_VIVO_WA_FUNCIONARIOS
    ventanas.push({
      hash: HASH_NO_REGISTRADO,
      ultimoEntranteMs: ahoraMs - 10 * 60 * 1000,
    });

    const alcanzables = await recuperarVentanas(env, ahoraMs, {
      fetchImpl: conVentanas(),
    });
    expect(alcanzables).toHaveLength(1);
    expect(alcanzables[0].destinatarioHash).toBe(HASH_FUNCIONARIO_A);
    expect(alcanzables[0].rol).toBe("coordinador");

    // Si el funcionario A sale de CONTROL_VIVO_WA_FUNCIONARIOS, deja de ser elegible
    const sinA = await recuperarVentanas(
      envProactivo({
        CONTROL_VIVO_WA_FUNCIONARIOS: `${HASH_FUNCIONARIO_B}:auditor`,
      }),
      ahoraMs,
      { fetchImpl: conVentanas() },
    );
    expect(sinA).toHaveLength(0);
  });

  test("no abre ventanas al vencer, con marca futura, error o espacio diferente", async () => {
    const ahora = Date.now();
    const env = envProactivo();
    for (const marca of [ahora - VENTANA_SERVICIO_WA_MS, ahora + 1]) {
      ventanas.splice(0, 1, {
        hash: HASH_FUNCIONARIO_A,
        ultimoEntranteMs: marca,
      });
      expect(
        await recuperarVentanas(env, ahora, { fetchImpl: conVentanas() }),
      ).toEqual([]);
    }
    ventanas[0].ultimoEntranteMs = ahora - 100;
    expect(
      await recuperarVentanas(
        { ...env, CONTROL_VIVO_AGENTE_WORKSPACE: randomUUID() },
        ahora,
        { fetchImpl: conVentanas() },
      ),
    ).toEqual([]);
    expect(
      await recuperarVentanas(env, ahora, {
        fetchImpl: (async () =>
          new Response(null, { status: 503 })) as typeof fetch,
      }),
    ).toEqual([]);
  });
  test("mensaje proactivo pasa la guarda de salida real, no tiene em-dash, NIT ni códigos de rubro", () => {
    const mensaje = construirMensajeProactivo({
      alerta: {
        id: "al-mat-1",
        codigo: "CUPO_EXCEDIDO",
        nivel: "bloqueo",
        mensaje: "Tope del rubro AGU-01 excedido para NIT 900123456-7",
        creadoEn: "2026-12-13T19:05:00.000Z",
        datos: {
          montoCop: "85000000",
          contrato: "CO1.PCCNTR.9826578",
        },
      },
      montoCop: 85_000_000n,
      referenciaContrato: "CO1.PCCNTR.9826578",
      urlBase: URL_BASE_PUBLICA,
    });

    expect(mensaje.texto).toContain(`${URL_BASE_PUBLICA}/mesa/alertas`);
    expect(mensaje.texto).toContain(
      "En entidades públicas, la autoridad competente decide cómo actuar.",
    );
    expect(mensaje.texto).toContain("$ 85.000.000");
    expect(mensaje.texto).toContain("CO1.PCCNTR.9826578");
    expect(mensaje.texto).not.toContain("—");
    expect(mensaje.texto).not.toContain("AGU-01");
    expect(mensaje.texto).not.toContain("900123456");

    // Validación directa con la guarda de salida real de apps/web/lib/agente
    const guardaFuncionario = evaluarGuardaSalida({
      texto: mensaje.texto,
      resultadosHerramientas: mensaje.resultadosHerramientas,
      urlBase: URL_BASE_PUBLICA,
      rol: "coordinador",
    });
    expect(guardaFuncionario.violaciones).toEqual([]);
    expect(guardaFuncionario.ok).toBe(true);
    expect(guardaFuncionario.enlacesValidados).toEqual([
      { kind: "mesa_alertas", key: null },
    ]);

    // Incluso bajo las reglas más estrictas (sin códigos de rubro permitidos) pasa en limpio
    const guardaEstricta = evaluarGuardaSalida({
      texto: mensaje.texto,
      resultadosHerramientas: mensaje.resultadosHerramientas,
      urlBase: URL_BASE_PUBLICA,
      rol: "publico",
    });
    expect(guardaEstricta.violaciones).toEqual([]);
    expect(guardaEstricta.ok).toBe(true);
  });

  test("respeta flag, ventana 24h, dedupe persistido, tope 1 por ronda, tope por hora y registra envío en agente.mensaje + Kapso simulado", async () => {
    const ahoraMs = Date.now();
    const archivoEstado = crearArchivoEstadoTemporal();
    const env = envProactivo({
      CONTROL_VIVO_PROACTIVO_ESTADO_ARCHIVO: archivoEstado,
      CONTROL_VIVO_AVISO_MAX_POR_HORA: "2",
      CONTROL_VIVO_AVISO_UMBRAL_COP: "50000000",
    });

    // A dentro de 24h; B fuera de 24h
    ventanas.push({
      hash: HASH_FUNCIONARIO_A,
      ultimoEntranteMs: ahoraMs - 60 * 60 * 1000,
    });
    ventanas.push({
      hash: HASH_FUNCIONARIO_B,
      ultimoEntranteMs: ahoraMs - (VENTANA_SERVICIO_WA_MS + 1_000),
    });

    const enviosKapso: Array<{ to: string; body: string }> = [];
    const llamadasKernel: Array<{
      estadoEntrega: string;
      direccion: string;
      destinatarioHash: string;
      idProveedor: string;
    }> = [];
    const llamadasGuarda: Array<{ idProveedor: string; texto: string }> = [];

    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/actions/agente.mensaje") {
        const body = JSON.parse(String(init?.body)) as {
          payload: {
            estadoEntrega: string;
            direccion: string;
            destinatarioHash: string;
            idProveedor: string;
          };
        };
        llamadasKernel.push(body.payload);
        return Response.json({
          ok: true,
          decision: "permitido",
          datos: {
            duplicado: false,
            reclamable: true,
            reclamado: body.payload.estadoEntrega === "en_proceso",
            permitidoPorCuota: true,
            debeEnviarAvisoLimite: false,
            presupuestoModeloDisponible: true,
            estadoEntrega: body.payload.estadoEntrega,
          },
        });
      }
      if (url.pathname === "/api/agente/envio-conversacional") {
        const body = JSON.parse(String(init?.body)) as {
          idProveedor: string;
          texto: string;
          resultadosHerramientas: unknown[];
        };
        llamadasGuarda.push({
          idProveedor: body.idProveedor,
          texto: body.texto,
        });
        const guarda = evaluarGuardaSalida({
          texto: body.texto,
          resultadosHerramientas: body.resultadosHerramientas,
          urlBase: URL_BASE_PUBLICA,
          rol: "coordinador",
        });
        if (!guarda.ok) {
          return Response.json(
            { ok: false, violaciones: guarda.violaciones },
            { status: 422 },
          );
        }
        return Response.json({
          partes: [body.texto],
          cuerpo: body.texto,
          intencionEfectiva: "consulta_mesa",
          enlaces: guarda.enlacesValidados,
          hashRespuesta: "a".repeat(64),
          longitudTexto: body.texto.length,
        });
      }
      if (url.origin === "https://kapso.local") {
        const body = JSON.parse(String(init?.body)) as {
          to: string;
          text: { body: string };
        };
        enviosKapso.push({ to: body.to, body: body.text.body });
        return Response.json({
          messages: [{ id: `wamid.${enviosKapso.length}` }],
        });
      }
      throw new Error(`Destino inesperado: ${url.toString()}`);
    }) as typeof fetch;

    const alerta1 = {
      id: "al-pro-1",
      codigo: "CUPO_EXCEDIDO",
      nivel: "bloqueo",
      mensaje: "Tope excedido",
      creadoEn: "2026-12-13T19:55:00.000Z",
      datos: { montoCop: "90000000", contrato: "CO1.PCCNTR.100001" },
    };
    const alerta2 = {
      id: "al-pro-2",
      codigo: "FACTURA_DUPLICADA",
      nivel: "bloqueo",
      mensaje: "Factura duplicada",
      creadoEn: "2026-12-13T19:56:00.000Z",
      datos: { montoCop: "60000000", contrato: "CO1.PCCNTR.100002" },
    };
    const alerta3 = {
      id: "al-pro-3",
      codigo: "SOBREPRECIO",
      nivel: "bloqueo",
      mensaje: "Precio alto",
      creadoEn: "2026-12-13T19:57:00.000Z",
      datos: { montoCop: "80000000", contrato: "CO1.PCCNTR.100003" },
    };

    // 1) Con flag apagado no envía nada
    const apagado = await ejecutarAvisosProactivos({
      alertasNuevas: [alerta1],
      env: { ...env, CONTROL_VIVO_AVISOS_PROACTIVOS: "0" },
      http: {
        env: { ...env, CONTROL_VIVO_AVISOS_PROACTIVOS: "0" },
        fetchImpl: conVentanas(fetchImpl),
      },
      ahoraMs,
    });
    expect(apagado.enviados).toBe(0);
    expect(enviosKapso).toHaveLength(0);

    // 2) Ronda 1 con dos alertas materiales: máximo 1 aviso por funcionario por ronda, solo a A (ventana abierta)
    const r1 = await ejecutarAvisosProactivos({
      alertasNuevas: [alerta1, alerta2],
      env,
      http: { env, fetchImpl: conVentanas(fetchImpl) },
      ahoraMs,
    });
    expect(r1.enviados).toBe(1);
    expect(enviosKapso).toHaveLength(1);
    expect(enviosKapso[0].to).toBe(TEL_FUNCIONARIO_A);
    expect(enviosKapso[0].body).toContain("$ 90.000.000");
    expect(llamadasGuarda).toHaveLength(1);
    expect(llamadasKernel.map((l) => l.estadoEntrega)).toEqual([
      "recibido",
      "en_proceso",
      "respondido",
    ]);
    expect(llamadasKernel.every((l) => l.direccion === "saliente")).toBe(true);
    expect(
      llamadasKernel.every((l) => l.destinatarioHash === HASH_FUNCIONARIO_A),
    ).toBe(true);

    // 3) Dedupe persistido: reintentar la misma alerta1 en otra ronda no vuelve a enviar
    const r1Repetida = await ejecutarAvisosProactivos({
      alertasNuevas: [alerta1],
      env,
      http: { env, fetchImpl: conVentanas(fetchImpl) },
      ahoraMs: ahoraMs + 60_000,
    });
    expect(r1Repetida.enviados).toBe(0);
    expect(r1Repetida.omitidosDedupe).toBe(1);
    expect(enviosKapso).toHaveLength(1);

    // 4) Ronda 2 (10 min después): alerta2 sí se envía (2 de 2 permitidos por hora)
    const r2 = await ejecutarAvisosProactivos({
      alertasNuevas: [alerta1, alerta2],
      env,
      http: { env, fetchImpl: conVentanas(fetchImpl) },
      ahoraMs: ahoraMs + 10 * 60_000,
    });
    expect(r2.enviados).toBe(1);
    expect(enviosKapso).toHaveLength(2);
    expect(enviosKapso[1].body).toContain("$ 60.000.000");

    // 5) Ronda 3 (20 min después): alerta3 queda bloqueada por límite de 2 por hora
    const r3 = await ejecutarAvisosProactivos({
      alertasNuevas: [alerta3],
      env,
      http: { env, fetchImpl: conVentanas(fetchImpl) },
      ahoraMs: ahoraMs + 20 * 60_000,
    });
    expect(r3.enviados).toBe(0);
    expect(r3.omitidosLimiteHora).toBe(1);
    expect(enviosKapso).toHaveLength(2);

    // 6) Tras pasar > 1 hora (61 min después del primer envío): alerta3 ahora sí se envía
    const r4 = await ejecutarAvisosProactivos({
      alertasNuevas: [alerta3],
      env,
      http: { env, fetchImpl: conVentanas(fetchImpl) },
      ahoraMs: ahoraMs + 61 * 60_000,
    });
    expect(r4.enviados).toBe(1);
    expect(enviosKapso).toHaveLength(3);
    expect(enviosKapso[2].body).toContain("$ 80.000.000");

    // Ambos están disponibles. La factura de menor monto solo le interesa a A.
    ventanas[1].ultimoEntranteMs = ahoraMs - 1000;
    const porPersona = envProactivo({
      CONTROL_VIVO_WA_INTERESES: JSON.stringify({
        [HASH_FUNCIONARIO_A.toUpperCase()]: ["factura"],
        [HASH_FUNCIONARIO_B]: ["cupo"],
      }),
    });
    const ronda = await ejecutarAvisosProactivos({
      alertasNuevas: [
        { ...alerta1, id: "cupo-nuevo" },
        {
          ...alerta2,
          id: "factura-nueva",
          codigo: "DIFERENCIA_ENTRE_FUENTES",
          nivel: "revision",
        },
      ],
      env: porPersona,
      http: { env: porPersona, fetchImpl: conVentanas(fetchImpl) },
      ahoraMs,
    });
    expect(ronda.enviados).toBe(2);
    expect(enviosKapso.slice(3)).toEqual(
      expect.arrayContaining([
        {
          to: TEL_FUNCIONARIO_A,
          body: expect.stringContaining("$ 60.000.000"),
        },
        {
          to: TEL_FUNCIONARIO_B,
          body: expect.stringContaining("$ 90.000.000"),
        },
      ]),
    );
  });

  test("si la guarda de salida rechaza con 422, jamás llama a Kapso y cierra como fallido", async () => {
    const ahoraMs = Date.now();
    const env = envProactivo();
    ventanas.push({
      hash: HASH_FUNCIONARIO_A,
      ultimoEntranteMs: ahoraMs - 5 * 60_000,
    });

    let llamadasKapso = 0;
    const estadosKernel: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/actions/agente.mensaje") {
        const body = JSON.parse(String(init?.body)) as {
          payload: { estadoEntrega: string };
        };
        estadosKernel.push(body.payload.estadoEntrega);
        return Response.json({
          ok: true,
          decision: "permitido",
          datos: {
            duplicado: false,
            reclamable: true,
            reclamado: body.payload.estadoEntrega === "en_proceso",
            permitidoPorCuota: true,
            estadoEntrega: body.payload.estadoEntrega,
          },
        });
      }
      if (url.pathname === "/api/agente/envio-conversacional") {
        return Response.json(
          {
            ok: false,
            violaciones: [{ codigo: "NUMERO_NO_RESPALDADO", detalle: "x" }],
          },
          { status: 422 },
        );
      }
      if (url.origin === "https://kapso.local") {
        llamadasKapso += 1;
        return Response.json({ messages: [{ id: "wamid.nope" }] });
      }
      throw new Error(`Destino inesperado: ${url.toString()}`);
    }) as typeof fetch;

    const res = await ejecutarAvisosProactivos({
      alertasNuevas: [
        {
          id: "al-rechazo-422",
          codigo: "CUPO_EXCEDIDO",
          nivel: "bloqueo",
          mensaje: "Tope excedido",
          creadoEn: "2026-12-13T19:59:00.000Z",
          datos: { montoCop: "80000000" },
        },
      ],
      env,
      http: { env, fetchImpl: conVentanas(fetchImpl) },
      ahoraMs,
    });

    expect(res.enviados).toBe(0);
    expect(res.fallidos).toBe(1);
    expect(llamadasKapso).toBe(0);
    expect(estadosKernel).toEqual(["recibido", "en_proceso", "fallido"]);
  });

  test("ejecutarRonda dispara el aviso proactivo al confirmar la nota cuando hay cambio material y flag activo", async () => {
    const ahoraMs = Date.now();
    const env = envProactivo();
    ventanas.push({
      hash: HASH_FUNCIONARIO_A,
      ultimoEntranteMs: ahoraMs - 30 * 60_000,
    });

    const enviosKapso: Array<{ to: string; body: string }> = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/lecturas/pendientes") {
        return Response.json({
          asignacionesAbiertas: [],
          facturasPendientes: [],
          totales: { asignacionesAbiertas: 3, facturasPendientes: 0 },
        });
      }
      if (
        url.pathname === "/api/lecturas/alertas" &&
        url.searchParams.get("estado") === "resuelta"
      ) {
        return Response.json({ estado: "resuelta", total: 0, alertas: [] });
      }
      if (url.pathname === "/api/agente/caso") {
        expect(url.searchParams.get("alerta")).toBe(alerta.id);
        return Response.json({
          texto: "Borradores preparados",
          aviso: AVISO_CASO,
        });
      }
      if (url.pathname === "/api/agente/ronda") {
        return Response.json({ activo: true, candidatos: [], cupos: {} });
      }
      if (url.pathname === "/api/actions/agente.nota") {
        return Response.json({ ok: true, decision: "permitido", alertas: [] });
      }
      if (url.pathname === "/api/actions/agente.mensaje") {
        const body = JSON.parse(String(init?.body)) as {
          payload: { estadoEntrega: string };
        };
        return Response.json({
          ok: true,
          decision: "permitido",
          datos: {
            duplicado: false,
            reclamable: true,
            reclamado: body.payload.estadoEntrega === "en_proceso",
            permitidoPorCuota: true,
            estadoEntrega: body.payload.estadoEntrega,
          },
        });
      }
      if (url.pathname === "/api/agente/envio-conversacional") {
        const body = JSON.parse(String(init?.body)) as {
          texto: string;
          resultadosHerramientas: unknown[];
        };
        const guarda = evaluarGuardaSalida({
          texto: body.texto,
          resultadosHerramientas: body.resultadosHerramientas,
          urlBase: URL_BASE_PUBLICA,
          rol: "coordinador",
        });
        expect(guarda.ok).toBe(true);
        return Response.json({
          partes: [body.texto],
          cuerpo: body.texto,
          intencionEfectiva: "consulta_mesa",
          enlaces: guarda.enlacesValidados,
          hashRespuesta: "b".repeat(64),
          longitudTexto: body.texto.length,
        });
      }
      if (url.origin === "https://kapso.local") {
        const body = JSON.parse(String(init?.body)) as {
          to: string;
          text: { body: string };
        };
        enviosKapso.push({ to: body.to, body: body.text.body });
        return Response.json({ messages: [{ id: "wamid.ronda.1" }] });
      }
      throw new Error(`Destino inesperado: ${url.toString()}`);
    }) as typeof fetch;

    const alerta = {
      id: "al-ronda-mat-1",
      codigo: "FACTURA_DUPLICADA",
      nivel: "bloqueo",
      mensaje: "Factura duplicada",
      creadoEn: new Date(ahoraMs - 60_000).toISOString(),
      datos: { montoCop: "65000000", contrato: "CO1.PCCNTR.332211" },
    };

    const res = await ejecutarRonda(
      {
        definition: "ronda-control",
        occurrenceId: new Date(ahoraMs).toISOString(),
      },
      {
        tablero: {
          totalComprometidoCop: "200000000",
          rubros: [],
          alertasAbiertas: 1,
          actualizadoEn: new Date(ahoraMs).toISOString(),
        },
        alertas: {
          alertas: [alerta],
          ultimaNotaAgente: null,
          consultadoEn: new Date(ahoraMs).toISOString(),
        },
        cambio: {
          cambioDetectado: true,
          cursorAnterior: null,
          cursorActual: new Date(ahoraMs).toISOString(),
          huellaEstadoAnterior: null,
          huellaEstadoActual: "h1",
          alertasNuevas: [alerta],
          rubrosCongelados: [],
        },
      },
      { env, fetchImpl: conVentanas(fetchImpl) },
      async (_hash, _rol, autorizadas) => autorizadas,
    );

    expect(res).toBe("Ronda registrada.");
    expect(enviosKapso).toHaveLength(1);
    expect(enviosKapso[0].to).toBe(TEL_FUNCIONARIO_A);
    expect(enviosKapso[0].body).toContain(AVISO_CASO);
  });

  test("umbral monetario por defecto ($ 50.000.000) y mensajes sin monto o de revisión pasan la guarda real", () => {
    const alertas = [
      {
        id: "al-def-bajo",
        codigo: "PRECIO_SOBRE_REFERENCIA",
        nivel: "revision",
        mensaje: "Precio alto",
        creadoEn: "2026-12-13T19:00:00.000Z",
        datos: { montoCop: "49999999" },
      },
      {
        id: "al-def-alto",
        codigo: "PRECIO_SOBRE_REFERENCIA",
        nivel: "revision",
        mensaje: "Precio alto material",
        creadoEn: "2026-12-13T19:01:00.000Z",
        datos: { montoCop: "50000000" },
      },
      {
        id: "al-bloqueo-puro",
        codigo: "FACTURA_DUPLICADA",
        nivel: "bloqueo",
        mensaje: "Factura duplicada",
        creadoEn: "2026-12-13T19:02:00.000Z",
        datos: {},
      },
    ];
    const sel = seleccionarAlertasMateriales(alertas, {});
    expect(sel.map((x) => x.alerta.id)).toEqual([
      "al-bloqueo-puro",
      "al-def-alto",
    ]);

    for (const item of sel) {
      const msg = construirMensajeProactivo({
        alerta: item.alerta,
        montoCop: item.montoCop,
        referenciaContrato: item.referenciaContrato,
        urlBase: URL_BASE_PUBLICA,
      });
      expect(msg.texto).not.toContain("—");
      expect(msg.texto).toContain(
        "En entidades públicas, la autoridad competente decide cómo actuar.",
      );
      const g = evaluarGuardaSalida({
        texto: msg.texto,
        resultadosHerramientas: msg.resultadosHerramientas,
        urlBase: URL_BASE_PUBLICA,
        rol: "auditor",
      });
      expect(g.violaciones).toEqual([]);
      expect(g.ok).toBe(true);
    }
  });

  test("dedupe durable del kernel (duplicado: true) evita reenvío a Kapso aunque el archivo local esté vacío", async () => {
    const ahoraMs = Date.now();
    const env = envProactivo();
    ventanas.push({
      hash: HASH_FUNCIONARIO_A,
      ultimoEntranteMs: ahoraMs - 15 * 60_000,
    });

    let llamadasKapso = 0;
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/actions/agente.mensaje") {
        return Response.json({
          ok: true,
          repetido: true,
          decision: "permitido",
          datos: {
            duplicado: true,
            reclamable: false,
            permitidoPorCuota: false,
          },
        });
      }
      if (url.origin === "https://kapso.local") {
        llamadasKapso += 1;
        return Response.json({ messages: [{ id: "wamid.dup" }] });
      }
      throw new Error(`Destino inesperado: ${url.toString()}`);
    }) as typeof fetch;

    const res = await ejecutarAvisosProactivos({
      alertasNuevas: [
        {
          id: "al-dup-kernel",
          codigo: "CUPO_EXCEDIDO",
          nivel: "bloqueo",
          mensaje: "Tope excedido",
          creadoEn: "2026-12-13T19:58:00.000Z",
          datos: { montoCop: "70000000" },
        },
      ],
      env,
      http: { env, fetchImpl: conVentanas(fetchImpl) },
      ahoraMs,
    });

    expect(res.enviados).toBe(0);
    expect(res.omitidosDedupe).toBe(1);
    expect(llamadasKapso).toBe(0);
  });

  test("fail-closed: archivo de estado corrupto detiene envíos proactivos en la ronda", async () => {
    const ahoraMs = Date.now();
    const archivoEstado = crearArchivoEstadoTemporal();
    writeFileSync(archivoEstado, "{json roto", "utf8");
    const env = envProactivo({
      CONTROL_VIVO_PROACTIVO_ESTADO_ARCHIVO: archivoEstado,
      CONTROL_VIVO_AVISO_MAX_POR_HORA: "1",
    });

    ventanas.push({
      hash: HASH_FUNCIONARIO_A,
      ultimoEntranteMs: ahoraMs - 5 * 60_000,
    });

    let llamadasFetch = 0;
    const fetchImpl = (async () => {
      llamadasFetch += 1;
      return Response.json({ ok: true });
    }) as unknown as typeof fetch;

    const res = await ejecutarAvisosProactivos({
      alertasNuevas: [
        {
          id: "al-corrupto-1",
          codigo: "CUPO_EXCEDIDO",
          nivel: "bloqueo",
          mensaje: "Tope excedido",
          creadoEn: "2026-12-13T19:59:00.000Z",
          datos: { montoCop: "80000000" },
        },
      ],
      env,
      http: { env, fetchImpl: conVentanas(fetchImpl) },
      ahoraMs,
    });

    expect(res.enviados).toBe(0);
    expect(res.bloqueadoPorEstado).toBe(true);
    expect(llamadasFetch).toBe(0);
  });

  test("fail-closed: archivo de estado ilegible (directorio o sin permiso) detiene envíos proactivos", async () => {
    const ahoraMs = Date.now();
    const archivoEstado = crearArchivoEstadoTemporal();
    mkdirSync(archivoEstado, { recursive: true });
    const env = envProactivo({
      CONTROL_VIVO_PROACTIVO_ESTADO_ARCHIVO: archivoEstado,
      CONTROL_VIVO_AVISO_MAX_POR_HORA: "1",
    });

    ventanas.push({
      hash: HASH_FUNCIONARIO_A,
      ultimoEntranteMs: ahoraMs - 5 * 60_000,
    });

    let llamadasFetch = 0;
    const fetchImpl = (async () => {
      llamadasFetch += 1;
      return Response.json({ ok: true });
    }) as unknown as typeof fetch;

    const res = await ejecutarAvisosProactivos({
      alertasNuevas: [
        {
          id: "al-ilegible-1",
          codigo: "CUPO_EXCEDIDO",
          nivel: "bloqueo",
          mensaje: "Tope excedido",
          creadoEn: "2026-12-13T19:59:00.000Z",
          datos: { montoCop: "80000000" },
        },
      ],
      env,
      http: { env, fetchImpl: conVentanas(fetchImpl) },
      ahoraMs,
    });

    expect(res.enviados).toBe(0);
    expect(res.bloqueadoPorEstado).toBe(true);
    expect(llamadasFetch).toBe(0);
  });

  test("fail-closed: fallo al escribir el estado activa cerrojo en memoria y detiene más envíos en la misma ronda y rondas futuras", async () => {
    const ahoraMs = Date.now();
    const dirSoloLectura = mkdtempSync(join(tmpdir(), "cv-proactivo-ro-"));
    dirsTemporales.push(dirSoloLectura);
    const archivoEstado = join(dirSoloLectura, "estado.json");
    chmodSync(dirSoloLectura, 0o500);

    const env = envProactivo({
      CONTROL_VIVO_PROACTIVO_ESTADO_ARCHIVO: archivoEstado,
      CONTROL_VIVO_AVISO_MAX_POR_HORA: "5",
    });

    ventanas.push({
      hash: HASH_FUNCIONARIO_A,
      ultimoEntranteMs: ahoraMs - 5 * 60_000,
    });
    ventanas.push({
      hash: HASH_FUNCIONARIO_B,
      ultimoEntranteMs: ahoraMs - 5 * 60_000,
    });

    const enviosKapso: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/actions/agente.mensaje") {
        const body = JSON.parse(String(init?.body)) as {
          payload: { estadoEntrega: string };
        };
        return Response.json({
          ok: true,
          decision: "permitido",
          datos: {
            duplicado: false,
            reclamable: true,
            reclamado: body.payload.estadoEntrega === "en_proceso",
            permitidoPorCuota: true,
            estadoEntrega: body.payload.estadoEntrega,
          },
        });
      }
      if (url.pathname === "/api/agente/envio-conversacional") {
        const body = JSON.parse(String(init?.body)) as { texto: string };
        return Response.json({
          partes: [body.texto],
          cuerpo: body.texto,
          intencionEfectiva: "consulta_mesa",
          enlaces: [{ kind: "mesa_alertas", key: null }],
          hashRespuesta: "c".repeat(64),
          longitudTexto: body.texto.length,
        });
      }
      if (url.origin === "https://kapso.local") {
        const body = JSON.parse(String(init?.body)) as { to: string };
        enviosKapso.push(body.to);
        return Response.json({
          messages: [{ id: `wamid.w.${enviosKapso.length}` }],
        });
      }
      throw new Error(`Destino inesperado: ${url.toString()}`);
    }) as typeof fetch;

    // Ronda 1: tras enviar al primer funcionario, falla la escritura en disco -> detiene al segundo funcionario
    const r1 = await ejecutarAvisosProactivos({
      alertasNuevas: [
        {
          id: "al-write-fail-1",
          codigo: "CUPO_EXCEDIDO",
          nivel: "bloqueo",
          mensaje: "Tope excedido",
          creadoEn: "2026-12-13T19:59:00.000Z",
          datos: { montoCop: "80000000" },
        },
      ],
      env,
      http: { env, fetchImpl: conVentanas(fetchImpl) },
      ahoraMs,
    });

    expect(r1.enviados).toBe(1);
    expect(r1.bloqueadoPorEstado).toBe(true);
    expect(enviosKapso).toHaveLength(1);

    // Ronda 2 (incluso con ruta escribible): el cerrojo en memoria impide nuevos envíos en el proceso
    const envOtraRuta = envProactivo({
      CONTROL_VIVO_AVISO_MAX_POR_HORA: "5",
    });
    const r2 = await ejecutarAvisosProactivos({
      alertasNuevas: [
        {
          id: "al-write-fail-2",
          codigo: "FACTURA_DUPLICADA",
          nivel: "bloqueo",
          mensaje: "Factura duplicada",
          creadoEn: "2026-12-13T20:05:00.000Z",
          datos: { montoCop: "90000000" },
        },
      ],
      env: envOtraRuta,
      http: { env: envOtraRuta, fetchImpl: conVentanas(fetchImpl) },
      ahoraMs: ahoraMs + 5 * 60_000,
    });

    expect(r2.enviados).toBe(0);
    expect(r2.bloqueadoPorEstado).toBe(true);
    expect(enviosKapso).toHaveLength(1);
  });
});

test("el tope de avisos por hora solo puede bajar el valor por defecto", () => {
  const tope = MAX_AVISOS_PROACTIVOS_POR_HORA_DEFECTO;
  expect(limiteProactivoPorHora({})).toBe(tope);
  expect(limiteProactivoPorHora({ CONTROL_VIVO_AVISO_MAX_POR_HORA: "1" })).toBe(
    1,
  );
  expect(
    limiteProactivoPorHora({
      CONTROL_VIVO_AVISO_MAX_POR_HORA: String(tope + 7),
    }),
  ).toBe(tope);
  expect(
    limiteProactivoPorHora({ CONTROL_VIVO_AVISO_MAX_POR_HORA: "-2" }),
  ).toBe(tope);
});

test("la misma ronda decide por función e intereses sin extender permisos", async () => {
  const { decidirAvisos } = await import("../agent/lib/relevancia");
  const materiales = seleccionarAlertasMateriales(
    ["PAGO_DUPLICADO", "SIN_RECIBIDO", "FACTURA_DUPLICADA", "DESCONOCIDA"].map(
      (codigo, i) => ({
        id: String(i),
        codigo,
        mensaje: "",
        nivel: "bloqueo",
        creadoEn: new Date(0).toISOString(),
      }),
    ),
  );
  const filtros = JSON.stringify({
    [HASH_FUNCIONARIO_A]: ["factura"],
    [HASH_FUNCIONARIO_B]: ["pago"],
  });
  const elegir = (
    hash: string,
    rol: "receptor" | "aprobador" | "publico",
    config?: string,
  ) =>
    decidirAvisos(materiales, hash, rol, config).map(
      (item) => item.alerta.codigo,
    );
  expect(elegir(HASH_FUNCIONARIO_A, "aprobador", filtros)).toEqual([
    "FACTURA_DUPLICADA",
  ]);
  expect(elegir(HASH_FUNCIONARIO_B, "aprobador", filtros)).toEqual([
    "PAGO_DUPLICADO",
  ]);
  expect(elegir(HASH_FUNCIONARIO_A, "receptor")).toEqual(["SIN_RECIBIDO"]);
  expect(elegir(HASH_FUNCIONARIO_B, "receptor", filtros)).toEqual([]);
  expect(elegir(HASH_FUNCIONARIO_A, "publico")).toEqual([]);
  for (const config of [
    "{",
    "{}",
    JSON.stringify({ [HASH_FUNCIONARIO_A]: [] }),
  ])
    expect(elegir(HASH_FUNCIONARIO_A, "aprobador", config)).toEqual([]);
});

test("las señales de compras, pago y diferencias SECOP llegan a auditoría", async () => {
  const { decidirAvisos } = await import("../agent/lib/relevancia");
  const codigos = [
    "SEGREGACION_DE_FUNCIONES",
    "PROVEEDOR_SIN_PRECALIFICAR",
    "PROVEEDOR_SOBRE_MAXIMO",
    "SIN_SALDO_PAGABLE",
    "CAPACIDAD_FINANCIERA",
    "DIFERENCIA_ENTRE_FUENTES",
  ];
  const materiales = seleccionarAlertasMateriales(
    codigos.map((codigo, i) => ({
      codigo,
      id: String(i),
      nivel: i < 4 ? "bloqueo" : "revision",
      datos: i === 5 ? { diferenciaCop: "60000000" } : { montoCop: "60000000" },
      mensaje: "",
      creadoEn: new Date(0).toISOString(),
    })),
    {},
  );
  expect(
    decidirAvisos(materiales, HASH_FUNCIONARIO_B, "auditor").map(
      (m) => m.alerta.codigo,
    ),
  ).toEqual(codigos);
});
