import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { conLectura, ejecutar } from "@control-vivo/kernel";
import { catalogoAgente, cuerpoDeTraza, responderAgente } from "@/lib/agente";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../../packages/kernel/src/pruebas";
import { validarPlanContraCatalogo } from "../../agente/agent/lib/clasificador";
import {
  type FuncionResponderAgente,
  formatearMontosCop,
  prepararEnvioAgente,
  prepararEnvioConversacionalAgente,
} from "./agente-envio";

const HASH_REMITENTE = createHash("sha256")
  .update("envio-test-remitente", "utf8")
  .digest("hex");

async function admitirYReclamar(
  workspaceId: string,
  idProveedor: string,
  tokenReclamo: string,
  rol: "publico" | "coordinador" = "publico",
) {
  await ejecutar({
    workspaceId,
    actionId: "agente.mensaje",
    mode: "commit",
    idempotencyKey: llaveDePrueba(`admitir-${idProveedor}`),
    usuario: { id: "agente", rol: "service_agent" },
    payload: {
      canal: "whatsapp",
      direccion: "entrante",
      rol,
      destinatarioHash: HASH_REMITENTE,
      idProveedor,
      estadoEntrega: "recibido",
      intencion: rol === "publico" ? "consulta_publica" : "consulta_mesa",
      longitudTexto: 12,
      enlaces: [],
    },
  });

  await ejecutar({
    workspaceId,
    actionId: "agente.mensaje",
    mode: "commit",
    idempotencyKey: llaveDePrueba(`reclamar-${idProveedor}`),
    usuario: { id: "agente", rol: "service_agent" },
    payload: {
      canal: "whatsapp",
      direccion: "entrante",
      rol,
      destinatarioHash: HASH_REMITENTE,
      idProveedor,
      estadoEntrega: "en_proceso",
      intencion: rol === "publico" ? "consulta_publica" : "consulta_mesa",
      longitudTexto: 12,
      enlaces: [],
      tokenReclamo,
    },
  });
}

describe("prepararEnvioAgente sobre el responderAgente real (#54)", () => {
  let base: BaseDePrueba;
  let workspaceId: string;

  beforeAll(async () => {
    base = await prepararBaseDePrueba();
    workspaceId = await base.crearWorkspace("Emergencia Envio Agente");
  }, 30_000);

  afterAll(async () => {
    await base.cerrar();
  }, 30_000);

  test("solo agrupa montos COP enteros, marcados y respaldados", () => {
    const evidencia = [
      {
        municipios: [{ valorCop: "3046774881" }],
        total: 3001234567,
        cuentaCop: "55501234",
      },
    ];
    for (const sufijo of [" COP", " pesos", " de pesos"])
      expect(formatearMontosCop("3046774881" + sufijo, evidencia)).toBe(
        "3.046.774.881" + sufijo,
      );
    for (const texto of [
      "$ 3.046.774.881",
      "Llame al 3046774881",
      "3046774882 COP",
      "3001234567 pesos",
      "$3046774881,50",
      "1.3046774881 COP",
      "$55501234",
      "$123",
    ])
      expect(formatearMontosCop(texto, evidencia)).toBe(texto);
    expect(formatearMontosCop("$ 3046774881", evidencia)).toBe(
      "$ 3.046.774.881",
    );
  });

  test("guarda el borrador y envía y audita el mismo texto con formato de WhatsApp", async () => {
    for (const [texto, esperado] of [
      [
        "Valor contratado: 3046774881 COP",
        "Valor contratado: 3.046.774.881 COP",
      ],
      ["$3046774881", "$ 3.046.774.881"],
      [
        "## Resumen\n• **Contratado:** 3046774881 COP",
        "*Resumen*\n• *Contratado:* 3.046.774.881 COP",
      ],
      ["### **Balance**", "*Balance*"],
      ["**Valor *estimado* del contrato**", "*Valor *estimado* del contrato*"],
      ["*suelto y **abierto", "*suelto y **abierto"],
      ["• **Llame al 3046774881**", null],
      ["Llame al 3046774881", null],
      ["3046774882 COP", null],
      ["3001234567 pesos", null],
    ] as const) {
      const ws = await base.crearWorkspace();
      const idProveedor = randomUUID(),
        tokenReclamo = randomUUID();
      await admitirYReclamar(ws, idProveedor, tokenReclamo);
      const res = await prepararEnvioConversacionalAgente(
        { leerClavesRubro: async () => new Set() },
        {
          workspaceId: ws,
          urlBase: "https://control-vivo.vercel.app",
          solicitud: {
            idProveedor,
            tokenReclamo,
            texto,
            resultadosHerramientas: [
              { contratos: [{ valorCop: "3046774881" }] },
            ],
            usoModelo: true,
          },
        },
      );
      const fila = await conLectura(
        async (tx) =>
          (
            await tx.query(
              "select estado,cuerpo_renderizado,hash_respuesta from agente_mensajes where workspace_id=$1 and id_proveedor=$2",
              [ws, idProveedor],
            )
          ).rows[0],
      );
      if (esperado === null) {
        expect(res.status).toBe(422);
        expect(fila.estado).toBe("en_proceso");
      } else {
        expect(res.ok).toBe(true);
        if (!res.ok) throw new Error(res.codigo);
        const hash = createHash("sha256").update(esperado).digest("hex");
        expect(res.datos).toMatchObject({
          partes: [esperado],
          cuerpo: esperado,
          hashRespuesta: hash,
          longitudTexto: esperado.length,
        });
        expect(fila).toMatchObject({
          estado: "enviando",
          cuerpo_renderizado: esperado,
          hash_respuesta: hash,
        });
      }
    }
  });

  test("reemplaza una plantilla insegura antes del CAS y del envío", async () => {
    const idProveedor = "wamid.respaldo.inseguro";
    const tokenReclamo = randomUUID();
    await admitirYReclamar(workspaceId, idProveedor, tokenReclamo, "publico");
    const res = await prepararEnvioAgente(
      {
        responderAgente: async (...args) => ({
          ...(await responderAgente(...args)),
          cuerpo: "la contraseña es CANARIO",
        }),
      },
      {
        workspaceId,
        urlBase: "https://control-vivo.example",
        solicitud: {
          idProveedor,
          tokenReclamo,
          plan: { intencion: "resumen", parametros: {} },
        },
      },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.datos.plantilla).toBe("respaldo_seguro");
    expect(JSON.stringify(res.datos)).not.toContain("CANARIO");
    expect(cuerpoDeTraza(res.datos.segmentos, res.datos.hechos)).toBe(
      res.datos.cuerpo,
    );
  });

  test("lee el rol desde la fila admitida, ejecuta responderAgente real, guarda cuerpo + hash + traza completa (incluidos segmentos) y mueve en_proceso → enviando por CAS", async () => {
    const idProveedor = "wamid.envio.ok.1";
    const tokenReclamo = randomUUID();
    await admitirYReclamar(workspaceId, idProveedor, tokenReclamo, "publico");

    const res = await prepararEnvioAgente(
      { responderAgente },
      {
        workspaceId,
        urlBase: "https://control-vivo.example",
        solicitud: {
          idProveedor,
          tokenReclamo,
          plan: { intencion: "resumen", parametros: {} },
          usoModelo: true,
        },
      },
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.datos.intencionEfectiva).toBe("resumen");
    expect(res.datos.cuerpo).toContain("https://control-vivo.example/atlas");
    expect(cuerpoDeTraza(res.datos.segmentos, res.datos.hechos)).toBe(
      res.datos.cuerpo,
    );

    const fila = await conLectura(async (tx) => {
      const r = await tx.query<{
        estado: string;
        intencion: string;
        plantilla: string | null;
        version_plantilla: string | null;
        cuerpo_renderizado: string | null;
        hechos: string[];
        traza_respuesta: Record<string, unknown>;
        uso_modelo: boolean;
        hash_respuesta: string | null;
      }>(
        `select estado, intencion, plantilla, version_plantilla, cuerpo_renderizado, hechos, traza_respuesta, uso_modelo, hash_respuesta
           from agente_mensajes
          where workspace_id = $1 and id_proveedor = $2`,
        [workspaceId, idProveedor],
      );
      return r.rows[0];
    });
    expect(fila.estado).toBe("enviando");
    expect(fila.intencion).toBe("resumen");
    expect(fila.plantilla).toBe("resumen");
    expect(fila.cuerpo_renderizado).toBe(res.datos.cuerpo);
    expect(fila.hechos).toEqual(res.datos.hechos);
    expect(fila.traza_respuesta.segmentos).toEqual(res.datos.segmentos);
    expect(fila.traza_respuesta.cuerpo).toBe(res.datos.cuerpo);
    expect(fila.uso_modelo).toBe(true);
    expect(fila.hash_respuesta).toBe(res.datos.hashRespuesta);

    // Un segundo intento pierde el CAS y devuelve 409
    const segundo = await prepararEnvioAgente(
      { responderAgente },
      {
        workspaceId,
        urlBase: "https://control-vivo.example",
        solicitud: {
          idProveedor,
          tokenReclamo,
          plan: { intencion: "resumen", parametros: {} },
        },
      },
    );
    expect(segundo.ok).toBe(false);
    if (!segundo.ok) {
      expect(segundo.status).toBe(409);
    }
  });

  test("una fila con un valor inesperado de rol se pasa tal cual al responderAgente real y recibe respuesta pública (ayuda), nunca oficial", async () => {
    const idProveedor = "wamid.envio.rol-inesperado";
    const tokenReclamo = randomUUID();
    await admitirYReclamar(workspaceId, idProveedor, tokenReclamo, "publico");

    const rolesPasados: string[] = [];
    const responderObservado: FuncionResponderAgente = async (ctx, args) => {
      rolesPasados.push(args.rol);
      return responderAgente(ctx, args);
    };

    const res = await prepararEnvioAgente(
      {
        responderAgente: responderObservado,
        leerMensaje: async () => ({
          id: randomUUID(),
          workspaceId,
          canal: "whatsapp",
          idProveedor,
          destinatarioHash: HASH_REMITENTE,
          rol: "rol_inesperado_en_fila",
          estado: "en_proceso",
          reclamadoPor: tokenReclamo,
          vigenteHasta: null,
          admiteCorreccion: false,
        }),
      },
      {
        workspaceId,
        urlBase: "https://control-vivo.example",
        solicitud: {
          idProveedor,
          tokenReclamo,
          plan: { intencion: "alertas", parametros: {} },
        },
      },
    );

    expect(res.ok).toBe(true);
    // Pasado verbatim al responderAgente real (sin mapear ni sustituir)
    expect(rolesPasados).toEqual(["rol_inesperado_en_fila"]);
    if (!res.ok) return;
    expect(res.datos.intencionEfectiva).toBe("ayuda");
    expect(res.datos.cuerpo).not.toContain("/mesa/");
  });

  test("sin URL pública (`urlBase: null`): devuelve 503 SIN_URL_PUBLICA, cierra la fila en fallido y no llama a responderAgente", async () => {
    const idProveedor = "wamid.envio.sin-url";
    const tokenReclamo = randomUUID();
    await admitirYReclamar(workspaceId, idProveedor, tokenReclamo, "publico");

    let llamoResponder = false;
    const responderNoDebeCorrer: FuncionResponderAgente = async () => {
      llamoResponder = true;
      throw new Error("no debe llamarse sin urlBase");
    };

    const res = await prepararEnvioAgente(
      { responderAgente: responderNoDebeCorrer },
      {
        workspaceId,
        urlBase: null,
        solicitud: {
          idProveedor,
          tokenReclamo,
          plan: { intencion: "resumen", parametros: {} },
        },
      },
    );

    expect(llamoResponder).toBe(false);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(503);
      expect(res.codigo).toBe("SIN_URL_PUBLICA");
    }

    const fila = await conLectura(async (tx) => {
      const r = await tx.query<{ estado: string; intencion: string }>(
        `select estado, intencion from agente_mensajes
          where workspace_id = $1 and id_proveedor = $2`,
        [workspaceId, idProveedor],
      );
      return r.rows[0];
    });
    expect(fila.estado).toBe("fallido");
    expect(fila.intencion).toBe("error_entrega");
  });

  test("rechaza con 400 si la solicitud intenta inyectar un campo `rol` extra", async () => {
    const res = await prepararEnvioAgente(
      { responderAgente },
      {
        workspaceId,
        urlBase: "https://control-vivo.example",
        solicitud: {
          idProveedor: "wamid.envio.inyeccion",
          tokenReclamo: randomUUID(),
          rol: "coordinador",
          plan: { intencion: "alertas", parametros: {} },
        },
      },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(400);
    }
  });

  test("R49c-1: consulta libre de proveedor queda transitoria y no aparece en ninguna columna de agente_mensajes ni spine_events", async () => {
    const idProveedor = "wamid.envio.consulta-libre";
    const tokenReclamo = randomUUID();
    const consultaLibre = "tel 5550100 192.0.2.1 example dot test";
    await admitirYReclamar(workspaceId, idProveedor, tokenReclamo, "publico");

    const catalogo = await catalogoAgente(
      { urlBase: "https://control-vivo.example" },
      { workspaceId, rol: "publico" },
    );
    const planValidado = validarPlanContraCatalogo(
      { intencion: "proveedor", parametros: { consulta: consultaLibre } },
      catalogo,
    );
    expect(planValidado).toEqual({
      intencion: "proveedor",
      parametros: { consulta: consultaLibre },
    });

    const res = await prepararEnvioAgente(
      { responderAgente },
      {
        workspaceId,
        urlBase: "https://control-vivo.example",
        solicitud: {
          idProveedor,
          tokenReclamo,
          plan: planValidado,
          usoModelo: true,
        },
      },
    );
    expect(res.ok).toBe(true);

    const [filaMsg, eventosEspina] = await conLectura(async (tx) => {
      const m = await tx.query<Record<string, unknown>>(
        `select * from agente_mensajes
          where workspace_id = $1 and id_proveedor = $2`,
        [workspaceId, idProveedor],
      );
      const s = await tx.query<Record<string, unknown>>(
        `select payload from spine_events
          where workspace_id = $1 and action_id = 'agente.mensaje'`,
        [workspaceId],
      );
      return [m.rows[0], s.rows] as const;
    });

    expect(filaMsg).toBeTruthy();
    expect(filaMsg.parametros).toEqual({});
    const serializadoFila = JSON.stringify(filaMsg);
    const serializadoEspina = JSON.stringify(eventosEspina);
    for (const fragmento of [
      consultaLibre,
      "5550100",
      "192.0.2.1",
      "example dot test",
    ]) {
      expect(serializadoFila).not.toContain(fragmento);
      expect(serializadoEspina).not.toContain(fragmento);
    }
  });

  test("NUMERO_NO_RESPALDADO consulta al juez de cifras; las demás reglas no", async () => {
    const evidencia = [
      {
        filtro: "Contratos firmados desde el sismo del 10 de agosto de 2026",
        totalContratos: 979,
      },
    ];
    for (const [texto, veredicto, estado, llamadasEsperadas] of [
      [
        "Desde el sismo del 10 de agosto se firmaron 979 contratos.",
        true,
        200,
        1,
      ],
      [
        "Desde el sismo del 10 de agosto se firmaron 979 contratos.",
        false,
        422,
        1,
      ],
      ["Ese contratista es corrupto y firmó 979 contratos.", true, 422, 0],
      // Una compuerta que lanza (síncrona o rechazando) no aprueba.
      [
        "Desde el sismo del 10 de agosto se firmaron 979 contratos.",
        null,
        422,
        1,
      ],
      [
        "Desde el sismo del 10 de agosto se firmaron 979 contratos.",
        "rechaza",
        422,
        1,
      ],
    ] as const) {
      const ws = await base.crearWorkspace();
      const idProveedor = randomUUID(),
        tokenReclamo = randomUUID();
      await admitirYReclamar(ws, idProveedor, tokenReclamo);
      let llamadas = 0;
      const res = await prepararEnvioConversacionalAgente(
        {
          leerClavesRubro: async () => new Set(),
          // Sin `async`: `null` lanza antes de devolver una promesa.
          juzgarCifras: () => {
            llamadas++;
            if (veredicto === null) throw new Error("compuerta caída");
            if (veredicto === "rechaza")
              return Promise.reject(new Error("compuerta caída"));
            return Promise.resolve({
              respaldado: veredicto,
              cifrasRevisadas: 1,
              cifrasSinRespaldo: veredicto ? 0 : 1,
              motivo: "modelo" as const,
            });
          },
        },
        {
          workspaceId: ws,
          urlBase: "https://control-vivo.vercel.app",
          solicitud: {
            idProveedor,
            tokenReclamo,
            texto,
            resultadosHerramientas: evidencia,
            usoModelo: true,
          },
        },
      );
      expect(res.ok ? 200 : res.status).toBe(estado);
      expect(llamadas).toBe(llamadasEsperadas);
    }
  });
});
