import { describe, expect, test } from "bun:test";
import { randomBytes, randomUUID } from "node:crypto";
import {
  clavesPublicas,
  describirResultados,
} from "../../web/lib/agente/diagnostico-guarda";
import { evaluarGuardaSalida } from "../../web/lib/agente/guarda-salida";
import {
  LIMITE_LECTURA_ALERTAS,
  limpiarAlertasParaConversacion,
  type NivelFiltroAlertas,
} from "../agent/lib/etiquetas-alertas";
import { prechequearRondaAntesDelModelo } from "../agent/lib/limites";
import { construirAuthWhatsApp } from "../agent/lib/permisos-sesion";
import {
  crearEstadoInicial,
  type SnapshotAlerta,
  type SnapshotAlertas,
} from "../agent/lib/simulacion";
import { resolverRolWhatsApp } from "../agent/lib/whatsapp";
import leerAlertas, {
  consultarAlertasOperativas,
  ejecutarLecturaAlertas,
} from "../agent/tools/leer_alertas";

const ENV_PRUEBA = {
  CONTROL_VIVO_URL: "https://controlvivo.example",
  CONTROL_VIVO_AGENTE_TOKEN: "tok-prueba-alertas",
  CONTROL_VIVO_AGENTE_WORKSPACE: "ws-prueba-alertas",
};

function generarAlertasOperativas(
  cantidad: number,
  nivelFijo?: NivelFiltroAlertas,
): SnapshotAlerta[] {
  return Array.from({ length: cantidad }, (_, i) => ({
    id: `alerta-${i + 1}`,
    codigo: i % 2 === 0 ? "CUPO_EXCEDIDO" : "FACTURA_DUPLICADA",
    nivel: nivelFijo ?? (i % 2 === 0 ? "bloqueo" : "revision"),
    mensaje: `Alerta operativa ${i + 1}`,
    creadoEn: `2026-12-13T09:${String(i % 60).padStart(2, "0")}:00.000Z`,
  }));
}

describe("leer_alertas y limpiarAlertasParaConversacion", () => {
  test("preserva total real 135 con 100 filas devueltas cuando el servidor confirma excluirCodigo, marca truncado y desglose parcial", () => {
    const snapshot: SnapshotAlertas = {
      alertas: generarAlertasOperativas(100),
      total: 135,
      devueltas: 100,
      limite: 100,
      truncado: true,
      excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
      ultimaNotaAgente: null,
      consultadoEn: "2026-12-13T09:43:00.000Z",
    };

    const limpias = limpiarAlertasParaConversacion(snapshot);

    expect(limpias.totalAlertasOperativas).toBe(135);
    expect(limpias.cotaSuperiorAlertasOperativas).toBeNull();
    expect(limpias.totalConfiable).toBe(true);
    expect(limpias.devueltas).toBe(100);
    expect(limpias.mostrados).toBe(100);
    expect(limpias.truncado).toBe(true);
    expect(limpias.resumenPorReglaParcial).toBe(true);
    expect(limpias.filtroNivel).toBeNull();
    expect(
      limpias.resumenPorReglaDeLasDevueltas.reduce(
        (acc, r) => acc + r.cantidad,
        0,
      ),
    ).toBe(100);
    expect(limpias.notaConteo.toLowerCase()).toContain("parcial");
    expect(limpias.notaConteo).toContain("100");
    expect(limpias.notaConteo).toContain("135");
    expect(limpias.notaConteo).toContain("alertas operativas abiertas");
    expect(limpias.notaConteo).toContain("alertasAbiertas");
    expect(limpias.notaConteo).not.toContain("no es comparable");
    expect(JSON.stringify(limpias)).not.toContain("AGENTE_NOTA");
    expect(JSON.stringify(limpias)).not.toContain("AGENTE_MENSAJE");

    // La guarda numérica de salida debe respaldar tanto 135 como 100 (via mostrados/devueltas).
    const guarda = evaluarGuardaSalida({
      texto:
        "Hoy hay 135 alertas operativas abiertas. El desglose por regla es parcial y cubre las 100 más recientes.",
      resultadosHerramientas: [{ ok: true, status: 200, datos: limpias }],
      urlBase: "https://controlvivo.example",
      rol: "coordinador",
    });
    expect(guarda.ok).toBe(true);
  });

  test("no confía en total=201 con página truncada limpia si excluirCodigo es null o incompleto, y la guarda solo acepta 201 con calificador de cota", () => {
    // Contraejemplo exacto: 200 alertas operativas en página 1, fila 201 no devuelta es AGENTE_NOTA.
    const sinExclusion: SnapshotAlertas = {
      alertas: generarAlertasOperativas(200),
      total: 201,
      devueltas: 200,
      limite: 200,
      truncado: true,
      excluirCodigo: null,
      ultimaNotaAgente: null,
      consultadoEn: "2026-12-13T09:43:00.000Z",
    };

    const limpiasSinExclusion = limpiarAlertasParaConversacion(sinExclusion);
    expect(limpiasSinExclusion.devueltas).toBe(200);
    expect(limpiasSinExclusion.totalConfiable).toBe(false);
    expect(limpiasSinExclusion.totalAlertasOperativas).toBeNull();
    expect(limpiasSinExclusion.cotaSuperiorAlertasOperativas).toBe(201);
    expect(limpiasSinExclusion.truncado).toBe(true);
    expect(limpiasSinExclusion.resumenPorReglaParcial).toBe(true);
    expect(limpiasSinExclusion.notaConteo.toLowerCase()).toContain(
      "no confiable",
    );
    expect(limpiasSinExclusion.notaConteo).toContain("hasta 201");
    expect(JSON.stringify(limpiasSinExclusion)).not.toContain("AGENTE_NOTA");
    expect(JSON.stringify(limpiasSinExclusion)).not.toContain("AGENTE_MENSAJE");

    const herramientas = [
      { ok: true, status: 200, datos: limpiasSinExclusion },
    ];
    for (const calificador of [
      "hasta",
      "como máximo",
      "a lo sumo",
      "no más de",
    ]) {
      const okCalificada = evaluarGuardaSalida({
        texto: `No hay total operativo exacto: hay ${calificador} 201 alertas operativas abiertas y el desglose parcial cubre las 200 devueltas.`,
        resultadosHerramientas: herramientas,
        urlBase: "https://controlvivo.example",
        rol: "coordinador",
      });
      expect(okCalificada.ok).toBe(true);
    }

    // Afirmar la cota superior como conteo exacto debe rechazarse con NUMERO_NO_RESPALDADO.
    const rechazadaExacta = evaluarGuardaSalida({
      texto: "Hay 201 alertas operativas abiertas.",
      resultadosHerramientas: herramientas,
      urlBase: "https://controlvivo.example",
      rol: "coordinador",
    });
    expect(rechazadaExacta.ok).toBe(false);
    if (!rechazadaExacta.ok) {
      expect(rechazadaExacta.violaciones.map((v) => v.codigo)).toContain(
        "NUMERO_NO_RESPALDADO",
      );
    }

    // Un «hasta» lejos del número tampoco habilita afirmarlo como exacto.
    const rechazadaLejos = evaluarGuardaSalida({
      texto: "Hasta hoy hay 201 alertas operativas abiertas.",
      resultadosHerramientas: herramientas,
      urlBase: "https://controlvivo.example",
      rol: "coordinador",
    });
    expect(rechazadaLejos.ok).toBe(false);
    if (!rechazadaLejos.ok) {
      expect(rechazadaLejos.violaciones.map((v) => v.codigo)).toContain(
        "NUMERO_NO_RESPALDADO",
      );
    }

    // Exclusión parcial (falta AGENTE_MENSAJE) en página truncada tampoco es confiable.
    const exclusionParcial = limpiarAlertasParaConversacion({
      ...sinExclusion,
      excluirCodigo: "AGENTE_NOTA",
    });
    expect(exclusionParcial.totalConfiable).toBe(false);
    expect(exclusionParcial.totalAlertasOperativas).toBeNull();
    expect(exclusionParcial.cotaSuperiorAlertasOperativas).toBe(201);

    // Si la página está completa (no truncada), excluirCodigo=null sí permite conteo exacto tras filtrar en cliente.
    const paginaCompleta = limpiarAlertasParaConversacion({
      alertas: generarAlertasOperativas(2),
      total: 2,
      devueltas: 2,
      truncado: false,
      excluirCodigo: null,
      ultimaNotaAgente: null,
      consultadoEn: "2026-12-13T09:43:00.000Z",
    });
    expect(paginaCompleta.totalConfiable).toBe(true);
    expect(paginaCompleta.totalAlertasOperativas).toBe(2);
    expect(paginaCompleta.cotaSuperiorAlertasOperativas).toBeNull();
    expect(paginaCompleta.truncado).toBe(false);
  });

  test("si llegan trazas del agente en una página truncada, omite total exacto y la guarda solo acepta la cota calificada", () => {
    const snapshot: SnapshotAlertas = {
      alertas: [
        {
          id: "a-ruido",
          codigo: "AGENTE_NOTA",
          nivel: "aviso",
          mensaje: "Nota de ronda",
          creadoEn: "2026-12-13T09:40:00.000Z",
        },
        ...generarAlertasOperativas(2),
      ],
      total: 10,
      devueltas: 3,
      truncado: true,
      excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
      ultimaNotaAgente: null,
      consultadoEn: "2026-12-13T09:43:00.000Z",
    };

    const limpias = limpiarAlertasParaConversacion(snapshot);
    expect(limpias.devueltas).toBe(2);
    expect(limpias.totalAlertasOperativas).toBeNull();
    expect(limpias.totalConfiable).toBe(false);
    expect(limpias.cotaSuperiorAlertasOperativas).toBe(9);
    expect(limpias.truncado).toBe(true);
    expect(limpias.resumenPorReglaParcial).toBe(true);
    expect(limpias.notaConteo.toLowerCase()).toContain("no confiable");
    expect(limpias.notaConteo).toContain("hasta 9");
    expect(limpias.notaConteo.toLowerCase()).toContain(
      "no hay total operativo exacto",
    );
    expect(JSON.stringify(limpias)).not.toContain("AGENTE_NOTA");

    // Extremo a extremo (limpiador → guarda de salida): citar «hasta 9» pasa; exacto «9» se rechaza.
    const guardaCalificada = evaluarGuardaSalida({
      texto:
        "No hay total operativo exacto: hay hasta 9 alertas operativas abiertas y el desglose parcial cubre las 2 devueltas.",
      resultadosHerramientas: [{ ok: true, status: 200, datos: limpias }],
      urlBase: "https://controlvivo.example",
      rol: "coordinador",
    });
    expect(guardaCalificada.ok).toBe(true);

    const guardaExacta = evaluarGuardaSalida({
      texto:
        "Hay 9 alertas operativas abiertas y el desglose parcial cubre las 2 devueltas.",
      resultadosHerramientas: [{ ok: true, status: 200, datos: limpias }],
      urlBase: "https://controlvivo.example",
      rol: "coordinador",
    });
    expect(guardaExacta.ok).toBe(false);
    if (!guardaExacta.ok) {
      expect(guardaExacta.violaciones.map((v) => v.codigo)).toContain(
        "NUMERO_NO_RESPALDADO",
      );
    }
  });

  test("falla cerrado sin conteo ni cota cuando la respuesta omite o discrepa en el nivel pedido (wrong-level-count)", () => {
    const filaAviso: SnapshotAlerta = {
      id: "a-aviso",
      codigo: "SOBREPRECIO",
      nivel: "aviso",
      mensaje: "Aviso",
      creadoEn: "2026-12-13T09:41:00.000Z",
    };

    // Contraejemplo 1: pide nivel=bloqueo, responde nivel=aviso con 1 fila aviso, total=1, truncado=false.
    const avisoCompleta = limpiarAlertasParaConversacion(
      {
        alertas: [filaAviso],
        nivel: "aviso",
        total: 1,
        devueltas: 1,
        truncado: false,
        excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
        ultimaNotaAgente: null,
        consultadoEn: "2026-12-13T09:43:00.000Z",
      },
      { nivel: "bloqueo" },
    );
    expect(avisoCompleta.devueltas).toBe(0);
    expect(avisoCompleta.totalAlertasOperativas).toBeNull();
    expect(avisoCompleta.cotaSuperiorAlertasOperativas).toBeNull();
    expect(avisoCompleta.totalConfiable).toBe(false);
    expect(avisoCompleta.nivelConfirmadoPorServidor).toBe(false);
    expect(avisoCompleta.resumenPorReglaParcial).toBe(true);
    expect(avisoCompleta.notaConteo.toLowerCase()).toContain(
      "no se pudo confirmar",
    );

    // Contraejemplo 2: pide nivel=bloqueo, responde nivel=aviso con total=10, truncado=true (sin cota de otra población).
    const avisoTruncada = limpiarAlertasParaConversacion(
      {
        alertas: [filaAviso],
        nivel: "aviso",
        total: 10,
        devueltas: 1,
        truncado: true,
        excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
        ultimaNotaAgente: null,
        consultadoEn: "2026-12-13T09:43:00.000Z",
      },
      { nivel: "bloqueo" },
    );
    expect(avisoTruncada.devueltas).toBe(0);
    expect(avisoTruncada.totalAlertasOperativas).toBeNull();
    expect(avisoTruncada.cotaSuperiorAlertasOperativas).toBeNull();
    expect(avisoTruncada.totalConfiable).toBe(false);
    expect(avisoTruncada.nivelConfirmadoPorServidor).toBe(false);
    expect(avisoTruncada.resumenPorReglaParcial).toBe(true);

    // Nivel ausente/null al pedir nivel=bloqueo también falla cerrado sin conteo ni cota.
    const sinEcoNivel = limpiarAlertasParaConversacion(
      {
        alertas: [filaAviso, ...generarAlertasOperativas(1, "bloqueo")],
        total: 2,
        devueltas: 2,
        truncado: false,
        excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
        ultimaNotaAgente: null,
        consultadoEn: "2026-12-13T09:43:00.000Z",
      },
      { nivel: "bloqueo" },
    );
    expect(sinEcoNivel.devueltas).toBe(1);
    expect(sinEcoNivel.totalAlertasOperativas).toBeNull();
    expect(sinEcoNivel.cotaSuperiorAlertasOperativas).toBeNull();
    expect(sinEcoNivel.totalConfiable).toBe(false);
    expect(sinEcoNivel.nivelConfirmadoPorServidor).toBe(false);

    // Cuando el nivel coincide con el solicitado, sí entrega el total exacto.
    const nivelCoincidente = limpiarAlertasParaConversacion(
      {
        alertas: generarAlertasOperativas(2, "bloqueo"),
        nivel: "bloqueo",
        total: 2,
        devueltas: 2,
        truncado: false,
        excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
        ultimaNotaAgente: null,
        consultadoEn: "2026-12-13T09:43:00.000Z",
      },
      { nivel: "bloqueo" },
    );
    expect(nivelCoincidente.devueltas).toBe(2);
    expect(nivelCoincidente.totalAlertasOperativas).toBe(2);
    expect(nivelCoincidente.cotaSuperiorAlertasOperativas).toBeNull();
    expect(nivelCoincidente.totalConfiable).toBe(true);
    expect(nivelCoincidente.nivelConfirmadoPorServidor).toBe(true);

    // Consulta sin filtro de nivel y sin etiqueta en respuesta sigue funcionando igual.
    const sinFiltro = limpiarAlertasParaConversacion({
      alertas: generarAlertasOperativas(2),
      total: 2,
      devueltas: 2,
      truncado: false,
      excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
      ultimaNotaAgente: null,
      consultadoEn: "2026-12-13T09:43:00.000Z",
    });
    expect(sinFiltro.totalAlertasOperativas).toBe(2);
    expect(sinFiltro.totalConfiable).toBe(true);
    expect(sinFiltro.nivelConfirmadoPorServidor).toBe(true);
  });

  test("en una página completa con trazas del agente, filtra en cliente y mantiene el total exacto", () => {
    const snapshot: SnapshotAlertas = {
      alertas: [
        {
          id: "a-ruido",
          codigo: "AGENTE_MENSAJE",
          nivel: "aviso",
          mensaje: "Traza WhatsApp",
          creadoEn: "2026-12-13T09:40:00.000Z",
        },
        ...generarAlertasOperativas(2),
      ],
      total: 3,
      devueltas: 3,
      truncado: false,
      excluirCodigo: null,
      ultimaNotaAgente: null,
      consultadoEn: "2026-12-13T09:43:00.000Z",
    };

    const limpias = limpiarAlertasParaConversacion(snapshot);
    expect(limpias.devueltas).toBe(2);
    expect(limpias.totalAlertasOperativas).toBe(2);
    expect(limpias.totalConfiable).toBe(true);
    expect(limpias.cotaSuperiorAlertasOperativas).toBeNull();
    expect(limpias.truncado).toBe(false);
    expect(limpias.resumenPorReglaParcial).toBe(false);
    expect(JSON.stringify(limpias)).not.toContain("AGENTE_MENSAJE");
  });

  test("leer_alertas envía excluirCodigo=AGENTE_NOTA,AGENTE_MENSAJE y limite=200 y distingue nota filtrada vs sin filtro", async () => {
    const urls: URL[] = [];
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = new URL(
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url,
      );
      urls.push(url);
      const nivel = url.searchParams.get("nivel") as NivelFiltroAlertas | null;
      return Response.json({
        alertas: generarAlertasOperativas(100, nivel ?? undefined),
        total: 135,
        devueltas: 100,
        limite: LIMITE_LECTURA_ALERTAS,
        truncado: true,
        excluirCodigo: url.searchParams.get("excluirCodigo"),
        nivel,
        ultimaNotaAgente: null,
        consultadoEn: "2026-12-13T09:43:00.000Z",
      });
    }) as typeof fetch;

    const filtrada = await consultarAlertasOperativas(
      { nivel: "bloqueo" },
      { env: ENV_PRUEBA, fetchImpl },
    );

    expect(urls).toHaveLength(1);
    expect(urls[0].pathname).toBe("/api/lecturas/alertas");
    expect(urls[0].searchParams.get("excluirCodigo")).toBe(
      "AGENTE_NOTA,AGENTE_MENSAJE",
    );
    expect(urls[0].searchParams.get("limite")).toBe("200");
    expect(urls[0].searchParams.get("nivel")).toBe("bloqueo");

    expect(filtrada.ok).toBe(true);
    if (filtrada.ok) {
      expect(filtrada.datos.totalAlertasOperativas).toBe(135);
      expect(filtrada.datos.totalConfiable).toBe(true);
      expect(filtrada.datos.devueltas).toBe(100);
      expect(filtrada.datos.truncado).toBe(true);
      expect(filtrada.datos.resumenPorReglaParcial).toBe(true);
      expect(filtrada.datos.filtroNivel).toBe("bloqueo");
      expect(filtrada.datos.notaConteo).toContain(
        "alertas abiertas de nivel bloqueo",
      );
      expect(filtrada.datos.notaConteo).toContain("no es comparable");
      expect(filtrada.datos.notaConteo).not.toContain(
        "alertas operativas abiertas",
      );
    }

    const sinFiltro = await consultarAlertasOperativas(
      {},
      { env: ENV_PRUEBA, fetchImpl },
    );

    expect(urls).toHaveLength(2);
    expect(urls[1].searchParams.get("nivel")).toBeNull();
    expect(urls[1].searchParams.get("excluirCodigo")).toBe(
      "AGENTE_NOTA,AGENTE_MENSAJE",
    );
    expect(urls[1].searchParams.get("limite")).toBe("200");

    expect(sinFiltro.ok).toBe(true);
    if (sinFiltro.ok) {
      expect(sinFiltro.datos.filtroNivel).toBeNull();
      expect(sinFiltro.datos.notaConteo).toContain(
        "alertas operativas abiertas",
      );
      expect(sinFiltro.datos.notaConteo).toContain("alertasAbiertas");
      expect(sinFiltro.datos.notaConteo).not.toContain("no es comparable");
    }
  });

  test("una llamada con filtro nivel deja intacto estado.ultimasAlertas; sin nivel sí lo actualiza", async () => {
    const snapshotPrevio: SnapshotAlertas = {
      alertas: generarAlertasOperativas(3),
      total: 3,
      devueltas: 3,
      limite: LIMITE_LECTURA_ALERTAS,
      truncado: false,
      excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
      nivel: null,
      ultimaNotaAgente: null,
      consultadoEn: "2026-12-13T09:00:00.000Z",
    };
    const snapshotBloqueo: SnapshotAlertas = {
      alertas: generarAlertasOperativas(1, "bloqueo"),
      total: 1,
      devueltas: 1,
      limite: LIMITE_LECTURA_ALERTAS,
      truncado: false,
      excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
      nivel: "bloqueo",
      ultimaNotaAgente: null,
      consultadoEn: "2026-12-13T09:43:00.000Z",
    };
    const snapshotCompletoNuevo: SnapshotAlertas = {
      alertas: generarAlertasOperativas(4),
      total: 4,
      devueltas: 4,
      limite: LIMITE_LECTURA_ALERTAS,
      truncado: false,
      excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
      nivel: null,
      ultimaNotaAgente: null,
      consultadoEn: "2026-12-13T09:45:00.000Z",
    };

    const fetchImpl = (async (input: string | URL | Request) => {
      const url = new URL(
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url,
      );
      return Response.json(
        url.searchParams.get("nivel") ? snapshotBloqueo : snapshotCompletoNuevo,
      );
    }) as typeof fetch;

    let estado = {
      ...crearEstadoInicial(),
      ultimasAlertas: snapshotPrevio,
    };
    let actualizaciones = 0;
    const actualizarEstado = (fn: (actual: typeof estado) => typeof estado) => {
      actualizaciones += 1;
      estado = fn(estado);
    };

    const salidaFiltrada = await ejecutarLecturaAlertas(
      { nivel: "bloqueo" },
      { actualizarEstado, http: { env: ENV_PRUEBA, fetchImpl } },
    );
    expect(salidaFiltrada.ok).toBe(true);
    expect(actualizaciones).toBe(0);
    expect(estado.ultimasAlertas).toBe(snapshotPrevio);

    // También vía herramienta.execute({ nivel: "bloqueo" }) fuera de sesión eve:
    // no debe tocar estadoAgente.update.
    const envPrevio = {
      CONTROL_VIVO_URL: process.env.CONTROL_VIVO_URL,
      CONTROL_VIVO_AGENTE_TOKEN: process.env.CONTROL_VIVO_AGENTE_TOKEN,
      CONTROL_VIVO_AGENTE_WORKSPACE: process.env.CONTROL_VIVO_AGENTE_WORKSPACE,
    };
    const fetchPrevio = globalThis.fetch;
    try {
      Object.assign(process.env, ENV_PRUEBA);
      globalThis.fetch = fetchImpl;
      const destinatarioHash = randomBytes(32).toString("hex");
      const auth = construirAuthWhatsApp({
        destinatarioHash,
        ...resolverRolWhatsApp(destinatarioHash, {
          CONTROL_VIVO_WA_FUNCIONARIOS: `${destinatarioHash}:auditor`,
        }),
        workspaceId: randomUUID(),
      });
      const resolver = Reflect.get(leerAlertas, Symbol.for("eve.dynamic"));
      const herramienta = resolver({
        session: { auth: { current: auth }, schedule: undefined },
      }) as {
        execute: (input: {
          nivel?: "aviso" | "revision" | "bloqueo";
        }) => Promise<{ ok: boolean }>;
      };
      const salidaHerramienta = await herramienta.execute({ nivel: "bloqueo" });
      expect(salidaHerramienta.ok).toBe(true);
    } finally {
      globalThis.fetch = fetchPrevio;
      for (const [k, v] of Object.entries(envPrevio)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }

    // Sin filtro de nivel sí actualiza estado.ultimasAlertas.
    const salidaCompleta = await ejecutarLecturaAlertas(
      {},
      { actualizarEstado, http: { env: ENV_PRUEBA, fetchImpl } },
    );
    expect(salidaCompleta.ok).toBe(true);
    expect(actualizaciones).toBe(1);
    expect(estado.ultimasAlertas).toEqual(snapshotCompletoNuevo);
  });

  test("la descripción de la herramienta leer_alertas explica truncado, conteo no confiable y diferencia con filtro de nivel", () => {
    const destinatarioHash = randomBytes(32).toString("hex");
    const env = {
      CONTROL_VIVO_WA_FUNCIONARIOS: `${destinatarioHash}:auditor`,
    };
    const auth = construirAuthWhatsApp({
      destinatarioHash,
      ...resolverRolWhatsApp(destinatarioHash, env),
      workspaceId: randomUUID(),
    });
    const resolver = Reflect.get(leerAlertas, Symbol.for("eve.dynamic"));
    const herramienta = resolver({
      session: { auth: { current: auth }, schedule: undefined },
    }) as { description?: string } | null;

    expect(herramienta).not.toBeNull();
    expect(herramienta?.description).toContain("truncado");
    expect(herramienta?.description).toContain("totalAlertasOperativas");
    expect(herramienta?.description).toContain("resumenPorReglaDeLasDevueltas");
    expect(herramienta?.description).toContain("totalConfiable");
    expect(herramienta?.description).toContain("cotaSuperiorAlertasOperativas");
    expect(herramienta?.description).toContain("leer_tablero");
    expect(herramienta?.description).toContain("no es comparable");
  });

  test("prechequearRondaAntesDelModelo también pide limite=200 junto con excluirCodigo", async () => {
    const urlsAlertas: URL[] = [];
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = new URL(
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url,
      );
      if (url.pathname === "/api/lecturas/tablero") {
        return Response.json({
          totalComprometidoCop: "0",
          rubros: [],
          alertasAbiertas: 0,
          actualizadoEn: "2026-12-13T09:43:00.000Z",
        });
      }
      urlsAlertas.push(url);
      return Response.json({
        alertas: [],
        total: 0,
        devueltas: 0,
        limite: LIMITE_LECTURA_ALERTAS,
        truncado: false,
        excluirCodigo: url.searchParams.get("excluirCodigo"),
        nivel: null,
        ultimaNotaAgente: null,
        consultadoEn: "2026-12-13T09:43:00.000Z",
      });
    }) as typeof fetch;

    const pre = await prechequearRondaAntesDelModelo({
      env: ENV_PRUEBA,
      fetchImpl,
    });
    expect(pre.continuar).toBe(true);
    expect(urlsAlertas).toHaveLength(1);
    expect(urlsAlertas[0].searchParams.get("estado")).toBe("abierta");
    expect(urlsAlertas[0].searchParams.get("excluirCodigo")).toBe(
      "AGENTE_NOTA,AGENTE_MENSAJE",
    );
    expect(urlsAlertas[0].searchParams.get("limite")).toBe("200");
  });

  test("todas las claves emitidas por limpiarAlertasParaConversacion están en clavesPublicas de diagnostico-guarda", () => {
    const limpias = limpiarAlertasParaConversacion(
      {
        alertas: generarAlertasOperativas(2, "bloqueo"),
        total: 10,
        devueltas: 2,
        truncado: true,
        excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
        nivel: "bloqueo",
        ultimaNotaAgente: null,
        consultadoEn: "2026-12-13T09:43:00.000Z",
      },
      { nivel: "bloqueo" },
    );

    const clavesEmitidas = Object.keys(limpias);
    expect(clavesEmitidas.length).toBeGreaterThan(0);
    for (const clave of clavesEmitidas) {
      expect(clavesPublicas.has(clave)).toBe(true);
    }
    expect(clavesPublicas.has("resumenPorRegla")).toBe(false);

    const [desc] = describirResultados([limpias]);
    expect(desc.claves).toEqual(clavesEmitidas);
    expect(desc.claves).not.toContain("otra");
  });

  test("devuelve ok:false y no intenta sobrescribir estadoAgente cuando GET /api/lecturas/alertas responde 200 con cuerpo vacío o null", async () => {
    const fetchVacio = (async () =>
      new Response("null", {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof fetch;

    const resultado = await consultarAlertasOperativas(
      {},
      { env: ENV_PRUEBA, fetchImpl: fetchVacio },
    );

    expect(resultado.ok).toBe(false);
    expect(resultado.status).toBe(200);
    if (!resultado.ok) {
      expect(resultado.error?.codigo).toBe("RESPUESTA_VACIA");
    }

    // Ejecuta la herramienta completa con 200 vacío: si entrara a estadoAgente.update
    // fuera de sesión eve lanzaría error; al devolver ok:false preserva el estado.
    const envPrevio = {
      CONTROL_VIVO_URL: process.env.CONTROL_VIVO_URL,
      CONTROL_VIVO_AGENTE_TOKEN: process.env.CONTROL_VIVO_AGENTE_TOKEN,
      CONTROL_VIVO_AGENTE_WORKSPACE: process.env.CONTROL_VIVO_AGENTE_WORKSPACE,
    };
    const fetchPrevio = globalThis.fetch;
    try {
      Object.assign(process.env, ENV_PRUEBA);
      globalThis.fetch = fetchVacio;
      const destinatarioHash = randomBytes(32).toString("hex");
      const auth = construirAuthWhatsApp({
        destinatarioHash,
        ...resolverRolWhatsApp(destinatarioHash, {
          CONTROL_VIVO_WA_FUNCIONARIOS: `${destinatarioHash}:auditor`,
        }),
        workspaceId: randomUUID(),
      });
      const resolver = Reflect.get(leerAlertas, Symbol.for("eve.dynamic"));
      const herramienta = resolver({
        session: { auth: { current: auth }, schedule: undefined },
      }) as {
        execute: (input: {
          nivel?: "aviso" | "revision" | "bloqueo";
        }) => Promise<{ ok: boolean; status: number }>;
      };
      const salida = await herramienta.execute({});
      expect(salida.ok).toBe(false);
      expect(salida.status).toBe(200);
    } finally {
      globalThis.fetch = fetchPrevio;
      for (const [k, v] of Object.entries(envPrevio)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  test("devuelve ok:false ante 200 con cuerpo no-JSON ({textoCrudo}) o un objeto sin arreglo alertas", async () => {
    const fetchNoJson = (async () =>
      new Response("<html>pasarela</html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      })) as typeof fetch;

    const resNoJson = await consultarAlertasOperativas(
      {},
      { env: ENV_PRUEBA, fetchImpl: fetchNoJson },
    );
    expect(resNoJson.ok).toBe(false);
    expect(resNoJson.status).toBe(200);
    if (!resNoJson.ok) {
      expect(resNoJson.error?.codigo).toBe("RESPUESTA_VACIA");
    }

    const fetchSinAlertas = (async () =>
      Response.json({ total: 0, devueltas: 0 })) as typeof fetch;

    const resSinAlertas = await consultarAlertasOperativas(
      {},
      { env: ENV_PRUEBA, fetchImpl: fetchSinAlertas },
    );
    expect(resSinAlertas.ok).toBe(false);
    expect(resSinAlertas.status).toBe(200);
    if (!resSinAlertas.ok) {
      expect(resSinAlertas.error?.codigo).toBe("RESPUESTA_VACIA");
    }
  });

  test("rechaza 200 con alertas:[{}] sin lanzar y conserva filas válidas con totalConfiable=false ante mezcla con [{codigo:5}]", async () => {
    const fetchSoloInvalida = (async () =>
      Response.json({
        alertas: [{}],
        total: 1,
        devueltas: 1,
        truncado: false,
        excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
        ultimaNotaAgente: null,
        consultadoEn: "2026-12-13T09:43:00.000Z",
      })) as typeof fetch;

    const resSoloInvalida = await consultarAlertasOperativas(
      {},
      { env: ENV_PRUEBA, fetchImpl: fetchSoloInvalida },
    );
    expect(resSoloInvalida.ok).toBe(false);
    expect(resSoloInvalida.status).toBe(200);
    if (!resSoloInvalida.ok) {
      expect(resSoloInvalida.error?.codigo).toBe("RESPUESTA_VACIA");
    }

    const validas = generarAlertasOperativas(2);
    const fetchMixta = (async () =>
      Response.json({
        alertas: [...validas, { codigo: 5 }],
        total: 3,
        devueltas: 3,
        truncado: false,
        excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
        ultimaNotaAgente: null,
        consultadoEn: "2026-12-13T09:43:00.000Z",
      })) as typeof fetch;

    const resMixta = await consultarAlertasOperativas(
      {},
      { env: ENV_PRUEBA, fetchImpl: fetchMixta },
    );
    expect(resMixta.ok).toBe(true);
    if (resMixta.ok) {
      expect(resMixta.datos.devueltas).toBe(2);
      expect(resMixta.datos.alertas.map((a) => a.id)).toEqual([
        "alerta-1",
        "alerta-2",
      ]);
      expect(resMixta.datos.totalConfiable).toBe(false);
      expect(resMixta.datos.totalAlertasOperativas).toBeNull();
      expect(resMixta.datos.cotaSuperiorAlertasOperativas).toBe(3);
      expect(resMixta.datos.resumenPorReglaParcial).toBe(true);
      expect(resMixta.datos.notaConteo.toLowerCase()).toContain("no confiable");
    }
  });

  test("una página llena sin total ni truncado se marca truncada y no confiable; con una fila menos sigue exacta", () => {
    const llenaSinMetadatos = limpiarAlertasParaConversacion({
      alertas: generarAlertasOperativas(200),
      limite: 200,
      ultimaNotaAgente: null,
      consultadoEn: "2026-12-13T09:43:00.000Z",
    });
    expect(llenaSinMetadatos.devueltas).toBe(200);
    expect(llenaSinMetadatos.totalAlertasOperativas).toBeNull();
    expect(llenaSinMetadatos.totalConfiable).toBe(false);
    expect(llenaSinMetadatos.truncado).toBe(true);
    expect(llenaSinMetadatos.resumenPorReglaParcial).toBe(true);

    const incompletaSinMetadatos = limpiarAlertasParaConversacion({
      alertas: generarAlertasOperativas(199),
      limite: 200,
      ultimaNotaAgente: null,
      consultadoEn: "2026-12-13T09:43:00.000Z",
    });
    expect(incompletaSinMetadatos.devueltas).toBe(199);
    expect(incompletaSinMetadatos.totalAlertasOperativas).toBe(199);
    expect(incompletaSinMetadatos.totalConfiable).toBe(true);
    expect(incompletaSinMetadatos.truncado).toBe(false);
    expect(incompletaSinMetadatos.resumenPorReglaParcial).toBe(false);
  });

  test("consulta sin filtro de nivel no confía en respuestas etiquetadas con nivel (unexpected-level-trusted)", () => {
    const truncadaConNivel = limpiarAlertasParaConversacion({
      alertas: generarAlertasOperativas(2, "aviso"),
      total: 3,
      devueltas: 2,
      truncado: true,
      excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
      nivel: "aviso",
      ultimaNotaAgente: null,
      consultadoEn: "2026-12-13T09:43:00.000Z",
    });
    expect(truncadaConNivel.totalConfiable).toBe(false);
    expect(truncadaConNivel.totalAlertasOperativas).toBeNull();
    expect(truncadaConNivel.cotaSuperiorAlertasOperativas).toBeNull();
    expect(truncadaConNivel.resumenPorReglaParcial).toBe(true);

    const completaConNivel = limpiarAlertasParaConversacion({
      alertas: generarAlertasOperativas(2, "aviso"),
      total: 2,
      devueltas: 2,
      truncado: false,
      excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
      nivel: "aviso",
      ultimaNotaAgente: null,
      consultadoEn: "2026-12-13T09:43:00.000Z",
    });
    expect(completaConNivel.totalConfiable).toBe(false);
    expect(completaConNivel.totalAlertasOperativas).toBeNull();
    expect(completaConNivel.cotaSuperiorAlertasOperativas).toBeNull();
    expect(completaConNivel.resumenPorReglaParcial).toBe(true);
  });

  test("rechaza total fraccionario o no entero seguro sin truncarlo (fractional-count-certified)", () => {
    const fraccionarioTruncado = limpiarAlertasParaConversacion({
      alertas: generarAlertasOperativas(2),
      total: 3.5,
      devueltas: 2,
      truncado: true,
      excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
      ultimaNotaAgente: null,
      consultadoEn: "2026-12-13T09:43:00.000Z",
    });
    expect(fraccionarioTruncado.totalConfiable).toBe(false);
    expect(fraccionarioTruncado.totalAlertasOperativas).toBeNull();
    expect(fraccionarioTruncado.cotaSuperiorAlertasOperativas).toBeNull();

    const fraccionarioCompleto = limpiarAlertasParaConversacion({
      alertas: generarAlertasOperativas(2),
      total: 3.5,
      devueltas: 2,
      truncado: false,
      excluirCodigo: "AGENTE_NOTA,AGENTE_MENSAJE",
      ultimaNotaAgente: null,
      consultadoEn: "2026-12-13T09:43:00.000Z",
    });
    expect(fraccionarioCompleto.totalConfiable).toBe(false);
    expect(fraccionarioCompleto.totalAlertasOperativas).toBeNull();
    expect(fraccionarioCompleto.cotaSuperiorAlertasOperativas).toBeNull();
  });
});
