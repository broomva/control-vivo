import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import {
  CODIGO_ALERTA_MENSAJE_AGENTE,
  TIPOS_ENLACE_AGENTE,
} from "@control-vivo/ontology";
import { conLectura, ejecutar } from "../index";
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
});
