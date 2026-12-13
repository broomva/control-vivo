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

  test("lee el rol desde la fila admitida (ignora rol en petición), renderiza y mueve en_proceso → enviando por CAS", async () => {
    const idProveedor = "wamid.envio.ok.1";
    const tokenReclamo = randomUUID();

    await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      mode: "commit",
      idempotencyKey: llaveDePrueba("envio-admitir"),
      usuario: { id: "agente", rol: "service_agent" },
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_REMITENTE,
        idProveedor,
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 12,
        enlaces: [],
      },
    });

    await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      mode: "commit",
      idempotencyKey: llaveDePrueba("envio-reclamar"),
      usuario: { id: "agente", rol: "service_agent" },
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_REMITENTE,
        idProveedor,
        estadoEntrega: "en_proceso",
        intencion: "consulta_publica",
        longitudTexto: 12,
        enlaces: [],
        tokenReclamo,
      },
    });

    const rolesRecibidos: string[] = [];
    const responderFalso: FuncionResponderAgente = async (ctx, args) => {
      rolesRecibidos.push(args.rol);
      return {
        cuerpo: `Resumen verificado del plan.\n${ctx.urlBase}/#vista`,
        intencionEfectiva: "resumen",
        plantilla: "resumen_v1",
        version: "1",
        hechos: { totalComprometidoCop: "0" },
        enlaces: [{ kind: "vista", key: null }],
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
    expect(res.datos.intencionEfectiva).toBe("resumen");
    expect(res.datos.plantilla).toBe("resumen_v1");

    // La fila en PostgreSQL quedó en `enviando` con cuerpo, plantilla, versión, hechos, enlaces y uso_modelo=true
    const fila = await conLectura(async (tx) => {
      const r = await tx.query<{
        estado: string;
        intencion: string;
        plantilla: string | null;
        version_plantilla: string | null;
        cuerpo_renderizado: string | null;
        uso_modelo: boolean;
        hash_respuesta: string | null;
      }>(
        `select estado, intencion, plantilla, version_plantilla, cuerpo_renderizado, uso_modelo, hash_respuesta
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
    expect(fila.uso_modelo).toBe(true);
    expect(fila.hash_respuesta).toBe(res.datos.hashRespuesta);

    // Un segundo intento (o un token distinto) pierde el CAS y devuelve 409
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
