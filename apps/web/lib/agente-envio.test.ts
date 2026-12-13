import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { conLectura, ejecutar } from "@control-vivo/kernel";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../../packages/kernel/src/pruebas";
import {
  type FuncionResponderAgente,
  prepararEnvioAgente,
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

describe("prepararEnvioAgente (núcleo de POST /api/agente/envio)", () => {
  let base: BaseDePrueba;
  let workspaceId: string;

  beforeAll(async () => {
    base = await prepararBaseDePrueba();
    workspaceId = await base.crearWorkspace("Emergencia Envio Agente");
  }, 30_000);

  afterAll(async () => {
    await base.cerrar();
  }, 30_000);

  test("lee el rol desde la fila admitida, guarda cuerpo + hash + todos los campos de responderAgente y mueve en_proceso → enviando por CAS", async () => {
    const idProveedor = "wamid.envio.ok.1";
    const tokenReclamo = randomUUID();
    await admitirYReclamar(workspaceId, idProveedor, tokenReclamo, "publico");

    const rolesRecibidos: string[] = [];
    const responderFalso: FuncionResponderAgente = async (ctx, args) => {
      rolesRecibidos.push(args.rol);
      return {
        cuerpo: `Resumen verificado del plan.
${ctx.urlBase}/#vista`,
        intencionEfectiva: "resumen",
        plantilla: "resumen_v1",
        version: "1",
        hechos: { totalComprometidoCop: "0" },
        enlaces: [{ kind: "vista", key: null }],
        segmentos: ["encabezado_resumen", "pie_vista"],
      };
    };

    const res = await prepararEnvioAgente(
      { responderAgente: responderFalso },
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
    expect(rolesRecibidos).toEqual(["publico"]);
    if (!res.ok) return;
    expect(res.datos.cuerpo).toContain("https://control-vivo.example/#vista");
    expect(res.datos.segmentos).toEqual(["encabezado_resumen", "pie_vista"]);

    // Persiste cuerpo, hash, plantilla, versión, hechos, enlaces Y traza_respuesta completa (incluyendo `segmentos`)
    const fila = await conLectura(async (tx) => {
      const r = await tx.query<{
        estado: string;
        intencion: string;
        plantilla: string | null;
        version_plantilla: string | null;
        cuerpo_renderizado: string | null;
        traza_respuesta: Record<string, unknown>;
        uso_modelo: boolean;
        hash_respuesta: string | null;
      }>(
        `select estado, intencion, plantilla, version_plantilla, cuerpo_renderizado, traza_respuesta, uso_modelo, hash_respuesta
           from agente_mensajes
          where workspace_id = $1 and id_proveedor = $2`,
        [workspaceId, idProveedor],
      );
      return r.rows[0];
    });
    expect(fila.estado).toBe("enviando");
    expect(fila.intencion).toBe("resumen");
    expect(fila.plantilla).toBe("resumen_v1");
    expect(fila.version_plantilla).toBe("1");
    expect(fila.cuerpo_renderizado).toBe(res.datos.cuerpo);
    expect(fila.traza_respuesta.segmentos).toEqual([
      "encabezado_resumen",
      "pie_vista",
    ]);
    expect(fila.uso_modelo).toBe(true);
    expect(fila.hash_respuesta).toBe(res.datos.hashRespuesta);

    // Un segundo intento pierde el CAS y devuelve 409
    const segundo = await prepararEnvioAgente(
      { responderAgente: responderFalso },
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

  test("un rol inesperado en la fila admitida se pasa tal cual a responderAgente y recibe respuesta pública (nunca oficial)", async () => {
    const idProveedor = "wamid.envio.rol-inesperado";
    const tokenReclamo = randomUUID();
    await admitirYReclamar(workspaceId, idProveedor, tokenReclamo, "publico");

    const rolesRecibidos: string[] = [];
    const responderConValidacionRol: FuncionResponderAgente = async (
      ctx,
      args,
    ) => {
      rolesRecibidos.push(args.rol);
      // Simula la validación en tiempo de ejecución de PR #54: cualquier rol desconocido → público (`ayuda`)
      const esOficial = [
        "coordinador",
        "ordenador",
        "aprobador",
        "receptor",
        "auditor",
      ].includes(args.rol);
      if (!esOficial) {
        return {
          cuerpo: `Opciones públicas de Control Vivo.
${ctx.urlBase}/#vista`,
          intencionEfectiva: "ayuda",
          plantilla: "ayuda_publica_v1",
          version: "1",
          hechos: { rolTratadoComo: "publico" },
          enlaces: [{ kind: "vista", key: null }],
        };
      }
      return {
        cuerpo: `Alertas internas.
${ctx.urlBase}/mesa/alertas`,
        intencionEfectiva: "alertas",
        plantilla: "alertas_v1",
        version: "1",
        hechos: {},
        enlaces: [{ kind: "mesa_alertas", key: null }],
      };
    };

    const res = await prepararEnvioAgente(
      {
        responderAgente: responderConValidacionRol,
        leerMensaje: async () => ({
          id: randomUUID(),
          workspaceId,
          canal: "whatsapp",
          idProveedor,
          destinatarioHash: HASH_REMITENTE,
          rol: "rol_inesperado_en_fila",
          estado: "en_proceso",
          reclamadoPor: tokenReclamo,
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
    // Se pasó verbatim sin mapear ni defaultear en prepararEnvioAgente
    expect(rolesRecibidos).toEqual(["rol_inesperado_en_fila"]);
    if (!res.ok) return;
    expect(res.datos.intencionEfectiva).toBe("ayuda");
    expect(res.datos.cuerpo).not.toContain("/mesa/alertas");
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
    const responderNoDebeLlamarse: FuncionResponderAgente = async () => {
      throw new Error("no debe llamarse");
    };
    const res = await prepararEnvioAgente(
      { responderAgente: responderNoDebeLlamarse },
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
});
