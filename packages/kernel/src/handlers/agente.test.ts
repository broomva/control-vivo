import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHmac, randomBytes } from "node:crypto";
import { ROLES } from "@control-vivo/ontology";
import { GET as getAlertas } from "../../../../apps/web/app/api/lecturas/alertas/route";
import { usarResolvedorSesionEnPruebas } from "../../../../apps/web/app/api/lecturas/compartido";
import {
  type LeerSesionReal,
  sesionDesdeCabeceras,
} from "../../../../apps/web/lib/sesion";
import { conLectura } from "../db";
import { ejecutar } from "../ejecutor";
import { verificarEspina } from "../espina";
import "./index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../pruebas";

const sinCookieNavegador: LeerSesionReal = async () => null;

let base: BaseDePrueba;
let workspaceId: string;

const TELEFONO_FICTICIO = "570000000001";
const CLAVE_HASH_PRUEBA = randomBytes(24).toString("hex");
const HASH_DESTINATARIO = createHmac("sha256", CLAVE_HASH_PRUEBA)
  .update(TELEFONO_FICTICIO)
  .digest("hex");
const HASH_CUOTA = createHmac("sha256", CLAVE_HASH_PRUEBA)
  .update("570000000009")
  .digest("hex");

beforeAll(async () => {
  usarResolvedorSesionEnPruebas((solicitud) =>
    sesionDesdeCabeceras(solicitud.headers, sinCookieNavegador, process.env),
  );
  base = await prepararBaseDePrueba();
  workspaceId = await base.crearWorkspace("Emergencia Mensajes Agente");
}, 30_000);

afterAll(async () => {
  usarResolvedorSesionEnPruebas();
  await base.cerrar();
}, 30_000);

describe("acción agente.mensaje (Class A cero texto libre + Class B estado durable)", () => {
  test("solo service_agent puede ejecutar agente.mensaje; los demás roles son rechazados", async () => {
    const rolesProhibidos = ROLES.filter((rol) => rol !== "service_agent");
    for (const rol of rolesProhibidos) {
      const res = await ejecutar({
        workspaceId,
        actionId: "agente.mensaje",
        payload: {
          canal: "whatsapp",
          direccion: "entrante",
          rol: "publico",
          destinatarioHash: HASH_DESTINATARIO,
          idProveedor: `wamid.prohibido.${rol}`,
          estadoEntrega: "recibido",
          intencion: "consulta_publica",
          longitudTexto: 18,
          enlaces: [],
        },
        mode: "commit",
        idempotencyKey: llaveDePrueba(`agente-mensaje-prohibido-${rol}`),
        usuario: { id: `demo-${rol}`, rol },
      });
      expect(res.ok).toBe(false);
      expect(res.error?.codigo).toBe("ROL_NO_AUTORIZADO");
    }
  });

  test("rechaza resumen libre (.strict()) y números telefónicos crudos en destinatarioHash", async () => {
    const conResumen = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_DESTINATARIO,
        resumen: "Texto escrito por un ciudadano que no debe aceptarse",
        idProveedor: "wamid.con-resumen",
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 50,
        enlaces: [],
      },
      mode: "simulate",
      idempotencyKey: llaveDePrueba("agente-mensaje-rechaza-resumen"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(conResumen.ok).toBe(false);
    expect(conResumen.error?.codigo).toBe("ENTRADA_INVALIDA");

    const conNumeroCrudo = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: `+${TELEFONO_FICTICIO}`,
        idProveedor: "wamid.numero-crudo",
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 15,
        enlaces: [],
      },
      mode: "simulate",
      idempotencyKey: llaveDePrueba("agente-mensaje-numero-crudo"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(conNumeroCrudo.ok).toBe(false);
    expect(conNumeroCrudo.error?.codigo).toBe("ENTRADA_INVALIDA");
  });

  test("Class A1: ni nombre ni teléfono del mensaje aparecen en spine_events, resultado, alertas, agente_mensajes ni /api/lecturas/alertas", async () => {
    const nombreSensible = "Carlos Restrepo";
    const telefonoSensible = "570000000099";
    const textoUsuario = `Hola, soy ${nombreSensible}, llámame al +${telefonoSensible} sobre agua.`;
    const idProveedor = "wamid.clase-a.privacidad.1";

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
        longitudTexto: textoUsuario.length,
        enlaces: [],
        marcaProveedorMs: Date.UTC(2026, 11, 12, 18, 0, 0),
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("clase-a-admitir-1"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(admision.ok).toBe(true);
    expect(admision.datos.duplicado).toBe(false);
    expect(admision.datos.permitidoPorCuota).toBe(true);
    expect(admision.datos.estadoEntrega).toBe("recibido");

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
        intencion: "consulta_publica",
        longitudTexto: 94,
        enlaces: ["https://control-vivo.example/atlas?vista=territorio"],
        idSalidaProveedor: "wamid.out.clase-a.1",
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("clase-a-cerrar-1"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(cierre.ok).toBe(true);
    expect(cierre.datos.estadoEntrega).toBe("respondido");

    const lecturaDb = await conLectura(async (tx) => {
      const eventos = await tx.query(
        `select payload, resultado from spine_events
          where workspace_id = $1 and action_id = 'agente.mensaje'`,
        [workspaceId],
      );
      const alertas = await tx.query(
        `select codigo, mensaje, datos from alertas
          where workspace_id = $1 and codigo = 'AGENTE_MENSAJE'`,
        [workspaceId],
      );
      const mensajes = await tx.query(
        `select * from agente_mensajes
          where workspace_id = $1 and id_proveedor = $2`,
        [workspaceId, idProveedor],
      );
      return {
        eventos: eventos.rows,
        alertas: alertas.rows,
        mensajes: mensajes.rows,
      };
    });

    const respAlertas = await getAlertas(
      new Request("http://localhost/api/lecturas/alertas", {
        headers: {
          "x-demo-rol": "coordinador",
          "x-workspace-id": workspaceId,
        },
      }),
    );
    expect(respAlertas.status).toBe(200);
    const cuerpoAlertas = await respAlertas.text();

    const todoSerializado = JSON.stringify({
      admision,
      cierre,
      lecturaDb,
      cuerpoAlertas,
    });
    expect(todoSerializado).not.toContain(nombreSensible);
    expect(todoSerializado).not.toContain(telefonoSensible);
    expect(todoSerializado).not.toContain(TELEFONO_FICTICIO);
    expect(lecturaDb.mensajes).toHaveLength(1);
    expect(lecturaDb.mensajes[0].estado).toBe("respondido");
    expect(lecturaDb.mensajes[0].longitud_entrada).toBe(textoUsuario.length);
    expect(lecturaDb.mensajes[0].longitud_salida).toBe(94);
    expect(lecturaDb.mensajes[0].id_salida_proveedor).toBe(
      "wamid.out.clase-a.1",
    );
  });

  test("Class B: deduplicación durable entre workers, cuota en ventana de 10 min, aviso único de límite y estados terminales", async () => {
    const idDup = "wamid.durable.dup.1";

    // Primer worker admite el mensaje
    const primero = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_CUOTA,
        idProveedor: idDup,
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 20,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("durable-worker-a-1"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(primero.ok).toBe(true);
    expect(primero.datos.duplicado).toBe(false);
    expect(primero.datos.permitidoPorCuota).toBe(true);

    // Segundo worker distinto (otra idempotencyKey) recibe el mismo idProveedor → duplicado durable
    const duplicado = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_CUOTA,
        idProveedor: idDup,
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 20,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("durable-worker-b-dup"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(duplicado.ok).toBe(true);
    expect(duplicado.datos.duplicado).toBe(true);
    expect(duplicado.datos.permitidoPorCuota).toBe(false);
    expect(duplicado.alertas).toHaveLength(0);

    // Transición a estado terminal `fallido` cuando falla el modelo o queda vacío
    const fallo = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: "publico",
        destinatarioHash: HASH_CUOTA,
        idProveedor: idDup,
        estadoEntrega: "fallido",
        intencion: "sin_respuesta",
        longitudTexto: 0,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("durable-fallido-1"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(fallo.ok).toBe(true);
    expect(fallo.datos.estadoEntrega).toBe("fallido");

    // Completar la cuota de 6 mensajes públicos (ya van 1; 5 más pasan)
    for (let i = 2; i <= 6; i += 1) {
      const r = await ejecutar({
        workspaceId,
        actionId: "agente.mensaje",
        payload: {
          canal: "whatsapp",
          direccion: "entrante",
          rol: "publico",
          destinatarioHash: HASH_CUOTA,
          idProveedor: `wamid.cuota.${i}`,
          estadoEntrega: "recibido",
          intencion: "consulta_publica",
          longitudTexto: 10,
          enlaces: [],
        },
        mode: "commit",
        idempotencyKey: llaveDePrueba(`durable-cuota-${i}`),
        usuario: { id: "agente", rol: "service_agent" },
      });
      expect(r.ok).toBe(true);
      expect(r.datos.permitidoPorCuota).toBe(true);
      expect(r.datos.estadoEntrega).toBe("recibido");
    }

    // Mensaje #7 en la ventana: rechazado_limite y SÍ autoriza el único aviso de límite
    const septimo = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_CUOTA,
        idProveedor: "wamid.cuota.7",
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 10,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("durable-cuota-7"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(septimo.ok).toBe(true);
    expect(septimo.datos.permitidoPorCuota).toBe(false);
    expect(septimo.datos.estadoEntrega).toBe("rechazado_limite");
    expect(septimo.datos.debeEnviarAvisoLimite).toBe(true);

    // Mensaje #8 en la misma ventana: rechazado_limite y NO envía otro aviso saliente
    const octavo = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_CUOTA,
        idProveedor: "wamid.cuota.8",
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 10,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("durable-cuota-8"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(octavo.ok).toBe(true);
    expect(octavo.datos.permitidoPorCuota).toBe(false);
    expect(octavo.datos.estadoEntrega).toBe("rechazado_limite");
    expect(octavo.datos.debeEnviarAvisoLimite).toBe(false);

    // Cerrar un idProveedor inexistente bloquea con MENSAJE_NO_ENCONTRADO
    const huerfano = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: "publico",
        destinatarioHash: HASH_CUOTA,
        idProveedor: "wamid.inexistente",
        estadoEntrega: "respondido",
        intencion: "consulta_publica",
        longitudTexto: 12,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("durable-huerfano"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(huerfano.ok).toBe(false);
    expect(huerfano.decision).toBe("bloqueado");
    expect(huerfano.alertas[0]?.codigo).toBe("MENSAJE_NO_ENCONTRADO");

    const espina = await conLectura((tx) => verificarEspina(tx, workspaceId));
    expect(espina.integra).toBe(true);
  });
});
