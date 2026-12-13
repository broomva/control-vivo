import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHmac, randomBytes } from "node:crypto";
import { ROLES } from "@control-vivo/ontology";
import { conLectura } from "../db";
import { ejecutar } from "../ejecutor";
import { verificarEspina } from "../espina";
import "./index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../pruebas";

let base: BaseDePrueba;
let workspaceId: string;

const TELEFONO_FICTICIO = "570000000001";
const HASH_DESTINATARIO = createHmac("sha256", randomBytes(16).toString("hex"))
  .update(TELEFONO_FICTICIO)
  .digest("hex");

beforeAll(async () => {
  base = await prepararBaseDePrueba();
  workspaceId = await base.crearWorkspace("Emergencia Mensajes Agente");
}, 60_000);

afterAll(async () => {
  await base.cerrar();
}, 60_000);

describe("acción agente.mensaje (trazabilidad WhatsApp)", () => {
  test("solo service_agent puede registrar agente.mensaje; todo otro rol recibe ROL_NO_AUTORIZADO", async () => {
    const rolesProhibidos = ROLES.filter((rol) => rol !== "service_agent");
    for (const rol of rolesProhibidos) {
      const res = await ejecutar({
        workspaceId,
        actionId: "agente.mensaje",
        payload: {
          canal: "whatsapp",
          direccion: "saliente",
          rol: "publico",
          destinatarioHash: HASH_DESTINATARIO,
          resumen: "Intento no autorizado",
          enlaces: ["https://control-vivo.example/atlas"],
          idProveedor: `wamid.rol-${rol}`,
        },
        mode: "commit",
        idempotencyKey: llaveDePrueba(`msg-rol-${rol}`),
        usuario: { id: `demo-${rol}`, rol },
      });
      expect(res.ok).toBe(false);
      expect(res.error?.codigo).toBe("ROL_NO_AUTORIZADO");
    }
  });

  test("rechaza números telefónicos sin hash, resúmenes largos y más de 10 enlaces", async () => {
    const numeroCrudo = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: `+${TELEFONO_FICTICIO}`,
        resumen: "Consulta ciudadana",
        enlaces: [],
        idProveedor: "wamid.numero-crudo",
      },
      mode: "simulate",
      idempotencyKey: llaveDePrueba("msg-numero-crudo"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(numeroCrudo.ok).toBe(false);
    expect(numeroCrudo.error?.codigo).toBe("ENTRADA_INVALIDA");

    const resumenLargo = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: "coordinador",
        destinatarioHash: HASH_DESTINATARIO,
        resumen: "a".repeat(601),
        enlaces: [],
        idProveedor: "wamid.largo",
      },
      mode: "simulate",
      idempotencyKey: llaveDePrueba("msg-largo"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(resumenLargo.ok).toBe(false);
    expect(resumenLargo.error?.codigo).toBe("ENTRADA_INVALIDA");

    const demasiadosEnlaces = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: "publico",
        destinatarioHash: HASH_DESTINATARIO,
        resumen: "Demasiados enlaces",
        enlaces: Array.from({ length: 11 }, (_, i) => `/atlas#e${i}`),
        idProveedor: "wamid.enlaces",
      },
      mode: "simulate",
      idempotencyKey: llaveDePrueba("msg-enlaces"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(demasiadosEnlaces.ok).toBe(false);
    expect(demasiadosEnlaces.error?.codigo).toBe("ENTRADA_INVALIDA");
  });

  test("registra en espina, emite alerta AGENTE_MENSAJE marcada como mensaje y es idempotente por idProveedor", async () => {
    const solicitud = {
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp" as const,
        direccion: "saliente" as const,
        rol: "coordinador" as const,
        destinatarioHash: HASH_DESTINATARIO,
        resumen:
          "Alerta de cupo en rubro AGU-01: disponible 50.000.000 COP. Revisar en Mesa.",
        enlaces: ["https://control-vivo.example/mesa/alertas"],
        idProveedor: "wamid.saliente.001",
        estadoEntrega: "enviado" as const,
      },
      mode: "commit" as const,
      idempotencyKey: llaveDePrueba("msg-saliente-001"),
      usuario: { id: "agente", rol: "service_agent" as const },
    };

    const primera = await ejecutar(solicitud);
    expect(primera.ok).toBe(true);
    expect(primera.decision).toBe("permitido");
    expect(primera.eventoId).not.toBeNull();
    expect(primera.alertas).toHaveLength(1);
    expect(primera.alertas[0].nivel).toBe("aviso");
    expect(primera.alertas[0].codigo).toBe("AGENTE_MENSAJE");
    expect(primera.alertas[0].datos).toMatchObject({
      tipo: "mensaje",
      canal: "whatsapp",
      direccion: "saliente",
      rol: "coordinador",
      destinatarioHash: HASH_DESTINATARIO,
      enlaces: ["https://control-vivo.example/mesa/alertas"],
      idProveedor: "wamid.saliente.001",
      estadoEntrega: "enviado",
    });

    // Reintento con la misma idempotencyKey → repetido por idempotency_keys
    const mismaLlave = await ejecutar(solicitud);
    expect(mismaLlave.repetido).toBe(true);
    expect(mismaLlave.eventoId).toBe(primera.eventoId);

    // Reintento con otra idempotencyKey pero el mismo idProveedor → no duplica alerta
    const otraLlave = await ejecutar({
      ...solicitud,
      idempotencyKey: llaveDePrueba("msg-saliente-001-otra-llave"),
    });
    expect(otraLlave.ok).toBe(true);
    expect(otraLlave.alertas).toEqual([]);
    expect(otraLlave.datos).toMatchObject({
      repetidoPorProveedor: true,
      eventoPrevioId: primera.eventoId,
    });

    const alertasEnDb = await conLectura(async (tx) => {
      const r = await tx.query<{ total: string }>(
        `select count(*)::text as total
           from alertas
          where workspace_id = $1 and codigo = 'AGENTE_MENSAJE'`,
        [workspaceId],
      );
      return Number(r.rows[0].total);
    });
    expect(alertasEnDb).toBe(1);

    const espina = await conLectura((tx) => verificarEspina(tx, workspaceId));
    expect(espina.integra).toBe(true);
  });
});
