import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import {
  CODIGO_ALERTA_MENSAJE_AGENTE,
  TIPOS_ENLACE_AGENTE,
} from "@control-vivo/ontology";
import { admitirMensajeWhatsApp } from "../../../../apps/agente/agent/lib/whatsapp";
import { conLectura, conTransaccion, ejecutar } from "../index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../pruebas";

const HASH_DESTINATARIO = createHash("sha256")
  .update("usuario-publico-prueba-1", "utf8")
  .digest("hex");

const HASH_MAQUINA = createHash("sha256")
  .update("usuario-maquina-estados", "utf8")
  .digest("hex");

const HASH_ANTIGUO = createHash("sha256")
  .update("usuario-mensaje-antiguo", "utf8")
  .digest("hex");

const HASH_PRESUPUESTO = createHash("sha256")
  .update("usuario-presupuesto-diario", "utf8")
  .digest("hex");

describe("agente.mensaje (traza sin texto libre, enlaces L3, CAS + entrega_incierta + presupuesto)", () => {
  let base: BaseDePrueba;
  let workspaceId: string;

  beforeAll(async () => {
    base = await prepararBaseDePrueba();
    workspaceId = await base.crearWorkspace("Emergencia Mensajes Agente");
  }, 30_000);

  afterAll(async () => {
    await base.cerrar();
  }, 30_000);

  test("Clase A y alineación L3: cero texto libre, solo 7 tipos de enlace de PR #54 (key solo en vista_rubro)", async () => {
    expect([...TIPOS_ENLACE_AGENTE]).toEqual([
      "vista",
      "vista_rubro",
      "atlas",
      "atlas_territorio",
      "mesa",
      "mesa_acciones",
      "mesa_alertas",
    ]);

    const idProveedor = "wamid.clase-a.1";
    const tokenReclamo = randomUUID();
    const cuerpoServidor = [
      "Resumen del gasto verificado.",
      "https://control-vivo.example/#vista?rubro=salud-f1152716",
    ].join("\n");
    const hashRespuesta = createHash("sha256")
      .update(cuerpoServidor, "utf8")
      .digest("hex");

    // 1. El esquema rechaza cualquier intento de pasar `resumen` libre o `key` en enlace que no sea `vista_rubro`
    const conResumen = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_DESTINATARIO,
        idProveedor,
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 20,
        enlaces: [],
        resumen: "TEXTO_LIBRE_PROHIBIDO",
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("clase-a-rechaza-resumen"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(conResumen.ok).toBe(false);

    const enlaceKeyProhibida = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: "publico",
        destinatarioHash: HASH_DESTINATARIO,
        idProveedor,
        estadoEntrega: "enviando",
        intencion: "resumen",
        longitudTexto: 20,
        enlaces: [{ kind: "atlas", key: "inyeccion" }],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("clase-a-rechaza-key-atlas"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(enlaceKeyProhibida.ok).toBe(false);

    // 2. Flujo completo: admitir → en_proceso → enviando → respondido
    const admision = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_DESTINATARIO,
        idProveedor,
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 25,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("clase-a-admitir"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(admision.ok).toBe(true);
    expect(admision.datos.permitidoPorCuota).toBe(true);

    const reclamo = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_DESTINATARIO,
        idProveedor,
        estadoEntrega: "en_proceso",
        intencion: "consulta_publica",
        longitudTexto: 25,
        enlaces: [],
        tokenReclamo,
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("clase-a-reclamar"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(reclamo.ok).toBe(true);

    const enviando = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: "publico",
        destinatarioHash: HASH_DESTINATARIO,
        idProveedor,
        estadoEntrega: "enviando",
        intencion: "rubro",
        longitudTexto: cuerpoServidor.length,
        hashRespuesta,
        enlaces: [{ kind: "vista_rubro", key: "salud-f1152716" }],
        tokenReclamo,
        plantilla: "rubro_v1",
        versionPlantilla: "1",
        parametros: { rubro: "salud-f1152716" },
        hechos: { pagadoCop: "120000000" },
        cuerpoRenderizado: cuerpoServidor,
        usoModelo: true,
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("clase-a-enviando"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(enviando.ok).toBe(true);
    expect(enviando.datos.intencionEnvioRegistrada).toBe(true);

    const cierre = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: "publico",
        destinatarioHash: HASH_DESTINATARIO,
        idProveedor,
        estadoEntrega: "respondido",
        intencion: "rubro",
        longitudTexto: cuerpoServidor.length,
        hashRespuesta,
        enlaces: [{ kind: "vista_rubro", key: "salud-f1152716" }],
        idSalidaProveedor: "wamid.out.clase-a.1",
        tokenReclamo,
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("clase-a-cerrar"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(cierre.ok).toBe(true);

    const [filasMsg, filasAlertas] = await conLectura(async (tx) => {
      const m = await tx.query<{
        estado: string;
        intencion: string;
        plantilla: string | null;
        version_plantilla: string | null;
        uso_modelo: boolean;
        enlaces: unknown;
        hash_respuesta: string | null;
      }>(
        `select estado, intencion, plantilla, version_plantilla, uso_modelo, enlaces, hash_respuesta
           from agente_mensajes
          where workspace_id = $1 and id_proveedor = $2`,
        [workspaceId, idProveedor],
      );
      const a = await tx.query<{ codigo: string; mensaje: string }>(
        `select codigo, mensaje from alertas
          where workspace_id = $1 and codigo = $2`,
        [workspaceId, CODIGO_ALERTA_MENSAJE_AGENTE],
      );
      return [m.rows, a.rows] as const;
    });

    expect(filasMsg).toHaveLength(1);
    expect(filasMsg[0].estado).toBe("respondido");
    expect(filasMsg[0].intencion).toBe("rubro");
    expect(filasMsg[0].plantilla).toBe("rubro_v1");
    expect(filasMsg[0].version_plantilla).toBe("1");
    expect(filasMsg[0].uso_modelo).toBe(true);
    expect(filasMsg[0].hash_respuesta).toBe(hashRespuesta);
    expect(filasMsg[0].enlaces).toEqual([
      { kind: "vista_rubro", key: "salud-f1152716" },
    ]);
    expect(filasAlertas.length).toBeGreaterThanOrEqual(2);
  });

  test("Clase C y M4: CAS en SQL, enviando obligatorio antes de respondido, entrega_incierta al vencer enviando y concurrencia", async () => {
    const idCaida = "wamid.cas.caida.1";

    // 1. Worker A admite pero muere antes de reclamar
    const adm = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_MAQUINA,
        idProveedor: idCaida,
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 18,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("cas-admitir-1"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(adm.ok).toBe(true);

    // 2. Redelivery sobre `recibido` NO es duplicado: es reclamable
    const redelivery = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_MAQUINA,
        idProveedor: idCaida,
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 18,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("cas-redelivery-1"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(redelivery.datos.duplicado).toBe(false);
    expect(redelivery.datos.reclamable).toBe(true);

    // 3. Dos workers reclaman concurrentemente → exactamente 1 ganador
    const tokenW1 = randomUUID();
    const tokenW2 = randomUUID();
    const [r1, r2] = await Promise.all([
      ejecutar({
        workspaceId,
        actionId: "agente.mensaje",
        payload: {
          canal: "whatsapp",
          direccion: "entrante",
          rol: "publico",
          destinatarioHash: HASH_MAQUINA,
          idProveedor: idCaida,
          estadoEntrega: "en_proceso",
          intencion: "consulta_publica",
          longitudTexto: 18,
          enlaces: [],
          tokenReclamo: tokenW1,
          arrendamientoMs: 10_000,
        },
        mode: "commit",
        idempotencyKey: llaveDePrueba("cas-reclamo-w1"),
        usuario: { id: "agente", rol: "service_agent" },
      }),
      ejecutar({
        workspaceId,
        actionId: "agente.mensaje",
        payload: {
          canal: "whatsapp",
          direccion: "entrante",
          rol: "publico",
          destinatarioHash: HASH_MAQUINA,
          idProveedor: idCaida,
          estadoEntrega: "en_proceso",
          intencion: "consulta_publica",
          longitudTexto: 18,
          enlaces: [],
          tokenReclamo: tokenW2,
          arrendamientoMs: 10_000,
        },
        mode: "commit",
        idempotencyKey: llaveDePrueba("cas-reclamo-w2"),
        usuario: { id: "agente", rol: "service_agent" },
      }),
    ]);

    const ganadores = [
      { res: r1, token: tokenW1 },
      { res: r2, token: tokenW2 },
    ].filter((x) => x.res.ok && x.res.datos.reclamado === true);
    expect(ganadores).toHaveLength(1);
    const tokenGanador = ganadores[0].token;

    // 4. Saltar `enviando` (`en_proceso` → `respondido` directo) queda RECHAZADO por CAS
    const hashFinal = createHash("sha256").update("ok", "utf8").digest("hex");
    const sinIntencion = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: "publico",
        destinatarioHash: HASH_MAQUINA,
        idProveedor: idCaida,
        estadoEntrega: "respondido",
        intencion: "resumen",
        longitudTexto: 42,
        hashRespuesta: hashFinal,
        enlaces: [{ kind: "atlas", key: null }],
        idSalidaProveedor: "wamid.out.sin-intencion",
        tokenReclamo: tokenGanador,
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("cas-respondido-sin-enviando"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(sinIntencion.ok).toBe(false);
    expect(sinIntencion.decision).toBe("bloqueado");
    expect(sinIntencion.alertas[0]?.codigo).toBe("TRANSICION_NO_PERMITIDA");

    // 5. Graba intención `enviando`, luego cierra `respondido`
    const intencionEnv = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: "publico",
        destinatarioHash: HASH_MAQUINA,
        idProveedor: idCaida,
        estadoEntrega: "enviando",
        intencion: "resumen",
        longitudTexto: 42,
        hashRespuesta: hashFinal,
        enlaces: [{ kind: "atlas", key: null }],
        tokenReclamo: tokenGanador,
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("cas-enviando-1"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(intencionEnv.ok).toBe(true);
    expect(intencionEnv.datos.envioIniciadoEn).toBeTruthy();

    const respondido = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: "publico",
        destinatarioHash: HASH_MAQUINA,
        idProveedor: idCaida,
        estadoEntrega: "respondido",
        intencion: "resumen",
        longitudTexto: 42,
        hashRespuesta: hashFinal,
        enlaces: [{ kind: "atlas", key: null }],
        idSalidaProveedor: "wamid.out.cas.1",
        tokenReclamo: tokenGanador,
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("cas-respondido-1"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(respondido.ok).toBe(true);

    // 6. Sobrescribir terminal `respondido` → `fallido` se rechaza
    const intentoRegresion = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: "publico",
        destinatarioHash: HASH_MAQUINA,
        idProveedor: idCaida,
        estadoEntrega: "fallido",
        intencion: "error_entrega",
        longitudTexto: 0,
        enlaces: [],
        tokenReclamo: tokenGanador,
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("cas-regresion"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(intentoRegresion.ok).toBe(false);
    expect(intentoRegresion.alertas[0]?.codigo).toBe("TRANSICION_NO_PERMITIDA");

    // 7. Mensaje en `enviando` con arrendamiento expirado se cierra como terminal `entrega_incierta`
    const idEnvExpirado = "wamid.m4.enviando.expirado";
    const tokenEnv = randomUUID();
    await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_MAQUINA,
        idProveedor: idEnvExpirado,
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 16,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("m4-exp-admitir"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_MAQUINA,
        idProveedor: idEnvExpirado,
        estadoEntrega: "en_proceso",
        intencion: "consulta_publica",
        longitudTexto: 16,
        enlaces: [],
        tokenReclamo: tokenEnv,
        arrendamientoMs: 10_000,
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("m4-exp-reclamar"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: "publico",
        destinatarioHash: HASH_MAQUINA,
        idProveedor: idEnvExpirado,
        estadoEntrega: "enviando",
        intencion: "resumen",
        longitudTexto: 30,
        hashRespuesta: hashFinal,
        enlaces: [{ kind: "atlas", key: null }],
        tokenReclamo: tokenEnv,
        arrendamientoMs: 100,
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("m4-exp-enviando"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    await Bun.sleep(150);

    const trasExpirar = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_MAQUINA,
        idProveedor: idEnvExpirado,
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 16,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("m4-exp-redelivery"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(trasExpirar.ok).toBe(true);
    expect(trasExpirar.datos.duplicado).toBe(true);
    expect(trasExpirar.datos.reclamable).toBe(false);
    expect(trasExpirar.datos.estadoEntrega).toBe("entrega_incierta");
    expect(trasExpirar.datos.intencion).toBe("arrendamiento_expirado");
  });

  test("dos admisiones simultáneas reservan un solo turno de modelo", async () => {
    const ws = await base.crearWorkspace();
    const anterior = [
      process.env.CONTROL_VIVO_WA_LIMITE_MODELO_DIARIO,
      process.env.CONTROL_VIVO_WA_LIMITE_MODELO_USUARIO_DIARIO,
    ];
    try {
      process.env.CONTROL_VIVO_WA_LIMITE_MODELO_DIARIO = "1";
      process.env.CONTROL_VIVO_WA_LIMITE_MODELO_USUARIO_DIARIO = "1";
      const admitidos = await Promise.all(
        ["a", "b"].map((id) =>
          ejecutar({
            workspaceId: ws,
            actionId: "agente.mensaje",
            mode: "commit",
            idempotencyKey: llaveDePrueba("paralelo-" + id),
            usuario: { id: "agente", rol: "service_agent" },
            payload: {
              canal: "whatsapp",
              direccion: "entrante",
              rol: "publico",
              destinatarioHash: HASH_PRESUPUESTO,
              idProveedor: "wamid.paralelo." + id,
              estadoEntrega: "recibido",
              intencion: "consulta_publica",
              longitudTexto: 10,
              enlaces: [],
            },
          }),
        ),
      );
      expect(admitidos.every((r) => r.ok && r.datos.permitidoPorCuota)).toBe(
        true,
      );
      expect(
        admitidos.filter((r) => r.datos.presupuestoModeloDisponible),
      ).toHaveLength(1);
    } finally {
      for (const [i, k] of [
        "CONTROL_VIVO_WA_LIMITE_MODELO_DIARIO",
        "CONTROL_VIVO_WA_LIMITE_MODELO_USUARIO_DIARIO",
      ].entries()) {
        if (anterior[i] === undefined) delete process.env[k];
        else process.env[k] = anterior[i];
      }
    }
  });

  test("presupuesto diario de llamadas al modelo: al agotarse marca presupuestoModeloDisponible=false", async () => {
    const prev = process.env.CONTROL_VIVO_WA_LIMITE_MODELO_DIARIO;
    process.env.CONTROL_VIVO_WA_LIMITE_MODELO_DIARIO = "1";
    try {
      // Ya hubo >= 1 fila con uso_modelo=true en este workspace (de la prueba Clase A)
      const adm = await ejecutar({
        workspaceId,
        actionId: "agente.mensaje",
        payload: {
          canal: "whatsapp",
          direccion: "entrante",
          rol: "publico",
          destinatarioHash: HASH_PRESUPUESTO,
          idProveedor: "wamid.presupuesto.1",
          estadoEntrega: "recibido",
          intencion: "consulta_publica",
          longitudTexto: 20,
          enlaces: [],
        },
        mode: "commit",
        idempotencyKey: llaveDePrueba("presupuesto-agotado"),
        usuario: { id: "agente", rol: "service_agent" },
      });
      expect(adm.ok).toBe(true);
      expect(adm.datos.presupuestoModeloDisponible).toBe(false);
    } finally {
      if (prev === undefined) {
        delete process.env.CONTROL_VIVO_WA_LIMITE_MODELO_DIARIO;
      } else {
        process.env.CONTROL_VIVO_WA_LIMITE_MODELO_DIARIO = prev;
      }
    }
  });

  test("migración 050 + 051: idempotente en re-ejecución y conserva filas previas", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const dirMig = join(import.meta.dir, "../../migrations");
    const sql050 = readFileSync(
      join(dirMig, "050_agente_mensajes.sql"),
      "utf8",
    );
    const sql051 = readFileSync(
      join(dirMig, "051_agente_mensajes_estado.sql"),
      "utf8",
    );

    const conteoAntes = await conLectura(async (tx) => {
      const r = await tx.query<{ n: number }>(
        "select count(*)::int as n from agente_mensajes where workspace_id = $1",
        [workspaceId],
      );
      return r.rows[0].n;
    });
    expect(conteoAntes).toBeGreaterThan(0);

    await conLectura(async (tx) => {
      await tx.query(sql050);
      await tx.query(sql051);
      await tx.query(sql051);
    });

    const conteoDespues = await conLectura(async (tx) => {
      const r = await tx.query<{ n: number }>(
        "select count(*)::int as n from agente_mensajes where workspace_id = $1",
        [workspaceId],
      );
      return r.rows[0].n;
    });
    expect(conteoDespues).toBe(conteoAntes);
  });

  test("ventana de 24h y mensaje antiguo (2020): cierra directamente en fallido sin responder", async () => {
    const antiguo = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_ANTIGUO,
        idProveedor: "wamid.antiguo.2020",
        estadoEntrega: "recibido",
        intencion: "mensaje_antiguo",
        longitudTexto: 14,
        enlaces: [],
        marcaProveedorMs: Date.parse("2020-05-01T12:00:00Z"),
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("antiguo-2020"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(antiguo.ok).toBe(true);
    expect(antiguo.datos.estadoEntrega).toBe("fallido");
    expect(antiguo.datos.intencion).toBe("mensaje_antiguo");
    expect(antiguo.datos.reclamable).toBe(false);
    expect(antiguo.datos.permitidoPorCuota).toBe(false);
  });

  test("R49c-2: kernel real — 6 admitidos, 7.º rechazado y 7.º repetido autoriza a lo sumo un aviso de límite", async () => {
    const hashCuota = createHash("sha256")
      .update("usuario-r49c-cuota-repetido", "utf8")
      .digest("hex");
    const fetchContraKernelReal = (async (
      _url: string | URL | Request,
      init?: RequestInit,
    ) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        payload: Record<string, unknown>;
        mode: "commit" | "simulate";
        idempotencyKey: string;
      };
      const res = await ejecutar({
        workspaceId,
        actionId: "agente.mensaje",
        payload: body.payload,
        mode: body.mode,
        idempotencyKey: body.idempotencyKey,
        usuario: { id: "agente", rol: "service_agent" },
      });
      return Response.json(res, { status: res.ok ? 200 : 422 });
    }) as typeof fetch;

    const http = {
      env: {
        CONTROL_VIVO_URL: "https://control-vivo.test",
        CONTROL_VIVO_AGENTE_TOKEN: "token-prueba-r49c",
      },
      fetchImpl: fetchContraKernelReal,
    };

    for (let i = 1; i <= 6; i++) {
      const adm = await admitirMensajeWhatsApp({
        rol: "publico",
        destinatarioHash: hashCuota,
        idProveedor: `wamid.r49c.cuota.${i}`,
        intencion: "consulta_publica",
        longitudTexto: 10,
        marcaProveedorMs: Date.now(),
        http,
      });
      expect(adm.ok).toBe(true);
      expect(adm.permitidoPorCuota).toBe(true);
      expect(adm.debeEnviarAvisoLimite).toBe(false);
    }

    // 7.º mensaje: rechazado por cuota y autoriza exactamente 1 aviso
    const septimo = await admitirMensajeWhatsApp({
      rol: "publico",
      destinatarioHash: hashCuota,
      idProveedor: "wamid.r49c.cuota.7",
      intencion: "consulta_publica",
      longitudTexto: 10,
      marcaProveedorMs: Date.now(),
      http,
    });
    expect(septimo.ok).toBe(true);
    expect(septimo.duplicado).toBe(false);
    expect(septimo.permitidoPorCuota).toBe(false);
    expect(septimo.debeEnviarAvisoLimite).toBe(true);

    // Repetir el mismo 7.º id (`wa:admitir:wamid.r49c.cuota.7` -> `repetido: true` del kernel):
    // tratado como duplicado, NO vuelve a autorizar el aviso de límite
    const septimoRepetido = await admitirMensajeWhatsApp({
      rol: "publico",
      destinatarioHash: hashCuota,
      idProveedor: "wamid.r49c.cuota.7",
      intencion: "consulta_publica",
      longitudTexto: 10,
      marcaProveedorMs: Date.now(),
      http,
    });
    expect(septimoRepetido.ok).toBe(true);
    expect(septimoRepetido.duplicado).toBe(true);
    expect(septimoRepetido.permitidoPorCuota).toBe(false);
    expect(septimoRepetido.debeEnviarAvisoLimite).toBe(false);

    const autorizaciones = [septimo, septimoRepetido].filter(
      (r) => r.debeEnviarAvisoLimite,
    );
    expect(autorizaciones).toHaveLength(1);
  });

  test("R49c-3: fila en `enviando` con marca de hace 25 h y arrendamiento vencido hace 1 h cierra como `entrega_incierta` (nunca `fallido`)", async () => {
    const idEnvViejo = "wamid.r49c.enviando.25h";
    const tokenEnvViejo = randomUUID();
    const hashEnvViejo = createHash("sha256")
      .update("usuario-r49c-enviando-25h", "utf8")
      .digest("hex");
    const hashOtro = createHash("sha256")
      .update("usuario-r49c-disparador", "utf8")
      .digest("hex");
    const hashResp = createHash("sha256")
      .update("cuerpo", "utf8")
      .digest("hex");

    await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: hashEnvViejo,
        idProveedor: idEnvViejo,
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 12,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("r49c-3-admitir"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: hashEnvViejo,
        idProveedor: idEnvViejo,
        estadoEntrega: "en_proceso",
        intencion: "consulta_publica",
        longitudTexto: 12,
        enlaces: [],
        tokenReclamo: tokenEnvViejo,
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("r49c-3-reclamar"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: "publico",
        destinatarioHash: hashEnvViejo,
        idProveedor: idEnvViejo,
        estadoEntrega: "enviando",
        intencion: "resumen",
        longitudTexto: 20,
        hashRespuesta: hashResp,
        enlaces: [{ kind: "vista", key: null }],
        tokenReclamo: tokenEnvViejo,
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("r49c-3-enviando"),
      usuario: { id: "agente", rol: "service_agent" },
    });

    // Envejecer la fila: marca_proveedor_en hace 25 h y arrendamiento_hasta vencido hace 1 h
    await conTransaccion(async (tx) => {
      await tx.query(
        `update agente_mensajes
            set marca_proveedor_en = now() - interval '25 hours',
                arrendamiento_hasta = now() - interval '1 hour'
          where workspace_id = $1 and id_proveedor = $2`,
        [workspaceId, idEnvViejo],
      );
      return { confirmar: true, valor: undefined };
    });

    // Admitir otro mensaje dispara `cerrarMensajesExpirados`
    const otro = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: hashOtro,
        idProveedor: "wamid.r49c.disparador.1",
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 10,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("r49c-3-disparador"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(otro.ok).toBe(true);

    const filaFinal = await conLectura(async (tx) => {
      const r = await tx.query<{ estado: string; intencion: string }>(
        `select estado, intencion from agente_mensajes
          where workspace_id = $1 and id_proveedor = $2`,
        [workspaceId, idEnvViejo],
      );
      return r.rows[0];
    });
    expect(filaFinal.estado).toBe("entrega_incierta");
    expect(filaFinal.intencion).toBe("arrendamiento_expirado");
  });

  test("cuota móvil de 10 minutos excluye filas rechazado_limite para que reintentos no mantengan llena la ventana", async () => {
    const hashCuota = createHash("sha256")
      .update("w1-qa-cuota-rechazado", "utf8")
      .digest("hex");

    // 6 mensajes admitidos (llenan cuota pública = 6) + 2 rechazos `rechazado_limite`
    for (let i = 1; i <= 8; i++) {
      const r = await ejecutar({
        workspaceId,
        actionId: "agente.mensaje",
        payload: {
          canal: "whatsapp",
          direccion: "entrante",
          rol: "publico",
          destinatarioHash: hashCuota,
          idProveedor: `wamid.w1.cuota.${i}`,
          estadoEntrega: "recibido",
          intencion: "consulta_publica",
          longitudTexto: 8,
          enlaces: [],
        },
        mode: "commit",
        idempotencyKey: llaveDePrueba(`w1-cuota-${i}`),
        usuario: { id: "agente", rol: "service_agent" },
      });
      expect(r.ok).toBe(true);
      expect(r.datos.permitidoPorCuota).toBe(i <= 6);
    }

    // También insertamos un mensaje antiguo (`mensaje_antiguo`, estado `fallido`) reciente en la ventana:
    // tampoco debe contar contra los mensajes aceptados de la cuota móvil.
    const antiguo = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: hashCuota,
        idProveedor: "wamid.w1.cuota.antiguo",
        estadoEntrega: "recibido",
        intencion: "mensaje_antiguo",
        longitudTexto: 8,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("w1-cuota-antiguo"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(antiguo.ok).toBe(true);

    // Envejecemos SOLO los 6 mensajes admitidos fuera de la ventana (>11 min),
    // dejando los 2 `rechazado_limite` y 1 `mensaje_antiguo` recientes (<1 min) dentro de la ventana.
    await conTransaccion(async (tx) => {
      await tx.query(
        `update agente_mensajes
            set creado_en = now() - interval '11 minutes'
          where workspace_id = $1
            and destinatario_hash = $2
            and estado <> 'rechazado_limite'
            and intencion <> 'mensaje_antiguo'`,
        [workspaceId, hashCuota],
      );
      return { confirmar: true, valor: undefined };
    });

    // El siguiente mensaje DEBE ser admitido porque los 2 `rechazado_limite` no cuentan en `usados`
    const noveno = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: hashCuota,
        idProveedor: "wamid.w1.cuota.9",
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 8,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("w1-cuota-9"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(noveno.ok).toBe(true);
    expect(noveno.datos.permitidoPorCuota).toBe(true);
    expect(noveno.datos.estadoEntrega).toBe("recibido");
  });

  test("tope diario por usuario impide que un solo número agote el presupuesto del espacio y marcas futuras se rechazan", async () => {
    const prevUsuario =
      process.env.CONTROL_VIVO_WA_LIMITE_MODELO_USUARIO_DIARIO;
    process.env.CONTROL_VIVO_WA_LIMITE_MODELO_USUARIO_DIARIO = "2";
    try {
      const hashA = createHash("sha256")
        .update("r64-b-user-cap-a", "utf8")
        .digest("hex");
      const hashB = createHash("sha256")
        .update("r64-b-user-cap-b", "utf8")
        .digest("hex");

      // Usuario A consume 2 turnos con usoModelo=true
      for (let i = 1; i <= 2; i++) {
        const idP = `wamid.r64b.ucap.a.${i}`;
        const tok = `tok-r64b-${i}-abcdef`;
        await ejecutar({
          workspaceId,
          actionId: "agente.mensaje",
          payload: {
            canal: "whatsapp",
            direccion: "entrante",
            rol: "publico",
            destinatarioHash: hashA,
            idProveedor: idP,
            estadoEntrega: "recibido",
            intencion: "consulta_publica",
            longitudTexto: 10,
            enlaces: [],
          },
          mode: "commit",
          idempotencyKey: llaveDePrueba(`ucap-adm-${i}`),
          usuario: { id: "agente", rol: "service_agent" },
        });
        await ejecutar({
          workspaceId,
          actionId: "agente.mensaje",
          payload: {
            canal: "whatsapp",
            direccion: "entrante",
            rol: "publico",
            destinatarioHash: hashA,
            idProveedor: idP,
            estadoEntrega: "en_proceso",
            intencion: "consulta_publica",
            longitudTexto: 10,
            enlaces: [],
            tokenReclamo: tok,
          },
          mode: "commit",
          idempotencyKey: llaveDePrueba(`ucap-rec-${i}`),
          usuario: { id: "agente", rol: "service_agent" },
        });
        await ejecutar({
          workspaceId,
          actionId: "agente.mensaje",
          payload: {
            canal: "whatsapp",
            direccion: "saliente",
            rol: "publico",
            destinatarioHash: hashA,
            idProveedor: idP,
            estadoEntrega: "enviando",
            intencion: "consulta_publica",
            longitudTexto: 12,
            hashRespuesta: createHash("sha256").update(`r-${i}`).digest("hex"),
            enlaces: [],
            tokenReclamo: tok,
            usoModelo: true,
          },
          mode: "commit",
          idempotencyKey: llaveDePrueba(`ucap-env-${i}`),
          usuario: { id: "agente", rol: "service_agent" },
        });
      }

      // Tercer turno de usuario A: presupuesto agotado para A
      const terceroA = await ejecutar({
        workspaceId,
        actionId: "agente.mensaje",
        payload: {
          canal: "whatsapp",
          direccion: "entrante",
          rol: "publico",
          destinatarioHash: hashA,
          idProveedor: "wamid.r64b.ucap.a.3",
          estadoEntrega: "recibido",
          intencion: "consulta_publica",
          longitudTexto: 10,
          enlaces: [],
        },
        mode: "commit",
        idempotencyKey: llaveDePrueba("ucap-a-3"),
        usuario: { id: "agente", rol: "service_agent" },
      });
      expect(terceroA.ok).toBe(true);
      expect(terceroA.datos.presupuestoModeloDisponible).toBe(false);

      // Usuario B en el mismo workspace SÍ conserva su presupuesto disponible
      const primeroB = await ejecutar({
        workspaceId,
        actionId: "agente.mensaje",
        payload: {
          canal: "whatsapp",
          direccion: "entrante",
          rol: "publico",
          destinatarioHash: hashB,
          idProveedor: "wamid.r64b.ucap.b.1",
          estadoEntrega: "recibido",
          intencion: "consulta_publica",
          longitudTexto: 10,
          enlaces: [],
        },
        mode: "commit",
        idempotencyKey: llaveDePrueba("ucap-b-1"),
        usuario: { id: "agente", rol: "service_agent" },
      });
      expect(primeroB.ok).toBe(true);
      expect(primeroB.datos.presupuestoModeloDisponible).toBe(true);

      // Marca temporal en el futuro (+1 hora) se rechaza como fallido / mensaje_antiguo
      const futuro = await ejecutar({
        workspaceId,
        actionId: "agente.mensaje",
        payload: {
          canal: "whatsapp",
          direccion: "entrante",
          rol: "publico",
          destinatarioHash: hashB,
          idProveedor: "wamid.r64b.futuro.1",
          estadoEntrega: "recibido",
          intencion: "consulta_publica",
          longitudTexto: 10,
          enlaces: [],
          marcaProveedorMs: Date.now() + 60 * 60 * 1000,
        },
        mode: "commit",
        idempotencyKey: llaveDePrueba("ucap-futuro"),
        usuario: { id: "agente", rol: "service_agent" },
      });
      expect(futuro.ok).toBe(true);
      expect(futuro.datos.estadoEntrega).toBe("fallido");
      expect(futuro.datos.intencion).toBe("mensaje_antiguo");
    } finally {
      if (prevUsuario === undefined) {
        delete process.env.CONTROL_VIVO_WA_LIMITE_MODELO_USUARIO_DIARIO;
      } else {
        process.env.CONTROL_VIVO_WA_LIMITE_MODELO_USUARIO_DIARIO = prevUsuario;
      }
    }
  });
});

test("ventanas por espacio, límite durable de avisos y reserva solo al recibir", async () => {
  const base = await prepararBaseDePrueba();
  try {
    const workspaceId = await base.crearWorkspace();
    const otro = await base.crearWorkspace();
    const marca = Date.now() - 60000;
    const admitir = (id: string, saliente: boolean) =>
      ejecutar({
        workspaceId,
        actionId: "agente.mensaje",
        mode: "commit",
        usuario: { id: "agente", rol: "service_agent" },
        idempotencyKey: llaveDePrueba(id),
        payload: {
          canal: "whatsapp",
          direccion: saliente ? "saliente" : "entrante",
          rol: "auditor",
          destinatarioHash: HASH_DESTINATARIO,
          idProveedor: id,
          estadoEntrega: "recibido",
          intencion: saliente ? "alertas" : "consulta_mesa",
          longitudTexto: 8,
          enlaces: [],
          marcaProveedorMs: saliente ? Date.now() - 1000 : marca,
        },
      });
    const { leerVentanasWhatsApp } = await import("../lecturas/agente");
    expect((await admitir("wamid.saliente", true)).ok).toBe(false);
    expect((await admitir("proactivo:entrante", false)).ok).toBe(false);
    const entrada = await admitir("wamid.ventana", false);
    expect(entrada.ok && entrada.datos.llamadasModeloUsuarioHoy).toBe(0);
    const avisos = await Promise.all(
      [1, 2, 3, 4].map((i) => admitir("proactivo:" + i, true)),
    );
    expect(
      avisos.filter((a) => a.ok && a.datos.permitidoPorCuota),
    ).toHaveLength(3);
    expect(
      avisos.every((a) => a.ok && !a.datos.presupuestoModeloDisponible),
    ).toBe(true);
    expect(avisos.every((a) => a.ok && !a.datos.debeEnviarAvisoLimite)).toBe(
      true,
    );
    expect(await leerVentanasWhatsApp(workspaceId)).toEqual([
      { hash: HASH_DESTINATARIO, ultimoEntranteMs: marca },
    ]);
    expect(await leerVentanasWhatsApp(otro)).toEqual([]);
  } finally {
    await base.cerrar();
  }
}, 30000);
