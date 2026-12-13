import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { ROLES } from "@control-vivo/ontology";
import {
  extraerClavesDeLecturaPublica,
  formatearRespuestaWhatsApp,
} from "../../../../apps/agente/agent/lib/enlaces";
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
const HASH_MAQUINA = createHmac("sha256", CLAVE_HASH_PRUEBA)
  .update("570000000010")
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

describe("acción agente.mensaje (Class A cero texto/URL cruda + Class C máquina de estados CAS)", () => {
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

  test("rechaza resumen libre (.strict()), URLs crudas en enlaces y teléfonos crudos en destinatarioHash", async () => {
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

    const conUrlCruda = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: "publico",
        destinatarioHash: HASH_DESTINATARIO,
        idProveedor: "wamid.url-cruda",
        estadoEntrega: "respondido",
        intencion: "consulta_publica",
        longitudTexto: 50,
        enlaces: ["https://control-vivo.example/?aportante=marcador"],
      },
      mode: "simulate",
      idempotencyKey: llaveDePrueba("agente-mensaje-rechaza-url-cruda"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(conUrlCruda.ok).toBe(false);
    expect(conUrlCruda.error?.codigo).toBe("ENTRADA_INVALIDA");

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

  test("Class A: marcador en prosa, ruta URL, cada query y argumento de herramienta aparece 0 veces en todas las tablas, payloads y /api/lecturas/alertas", async () => {
    const marcadorProsa = `MARCADOR_PROSA_${randomBytes(4).toString("hex")}`;
    const marcadorRuta = `MARCADOR_RUTA_${randomBytes(4).toString("hex")}`;
    const marcadorQueryA = `MARCADOR_QA_${randomBytes(4).toString("hex")}`;
    const marcadorQueryR = `MARCADOR_QR_${randomBytes(4).toString("hex")}`;
    const marcadorQueryE = `MARCADOR_QE_${randomBytes(4).toString("hex")}`;
    const marcadorTool = `MARCADOR_TOOL_${randomBytes(4).toString("hex")}`;
    const nombreSensible = "Carlos Restrepo";
    const telefonoSensible = "570000000099";

    const claveAgua = ["agua-y-saneamiento", "12ab34cd"].join("-");
    const textoUsuario = `Hola soy ${nombreSensible} tel +${telefonoSensible} filtro ${marcadorTool}`;
    const lecturaServidor = {
      opciones: {
        rubros: [
          {
            clave: claveAgua,
            nombre: "Agua y saneamiento",
            frente: "vital",
          },
        ],
      },
    };
    const extraidas = extraerClavesDeLecturaPublica(lecturaServidor);
    const conjunto = {
      ...extraidas,
      vistasSugeridas: [{ kind: "inicio_rubro" as const, key: claveAgua }],
    };

    const respuestaModeloConMarcadores = [
      `Resumen ${marcadorProsa} sobre agua.`,
      `https://control-vivo.example/${marcadorRuta}?aportante=${marcadorQueryA}&rubro=${marcadorQueryR}&estado=${marcadorQueryE}`,
      `https://control-vivo.example/constancia/${marcadorRuta}`,
    ].join(" ");

    const formateada = formatearRespuestaWhatsApp(
      respuestaModeloConMarcadores,
      "publico",
      {
        conjunto,
        env: { CONTROL_VIVO_URL: "https://control-vivo.example" },
      },
    );
    expect(formateada.enlaces).toEqual([
      `https://control-vivo.example/?rubro=${claveAgua}`,
    ]);
    expect(formateada.paresAuditables).toEqual([
      { kind: "inicio_rubro", key: claveAgua },
    ]);

    const idProveedor = "wamid.clase-a.marcadores.1";
    const tokenReclamo = randomUUID();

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
        marcaProveedorMs: Date.now(),
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("clase-a-admitir"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(admision.ok).toBe(true);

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
        longitudTexto: textoUsuario.length,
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
        intencion: "consulta_publica",
        longitudTexto: formateada.longitudTexto,
        hashRespuesta: formateada.hashRespuesta,
        enlaces: formateada.paresAuditables,
        tokenReclamo,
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
        intencion: "consulta_publica",
        longitudTexto: formateada.longitudTexto,
        hashRespuesta: formateada.hashRespuesta,
        enlaces: formateada.paresAuditables,
        idSalidaProveedor: "wamid.out.clase-a.1",
        tokenReclamo,
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("clase-a-cerrar"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(cierre.ok).toBe(true);

    const todasTablas = await conLectura(async (tx) => {
      const eventos = await tx.query(
        "select payload, resultado from spine_events where workspace_id = $1",
        [workspaceId],
      );
      const alertas = await tx.query(
        "select codigo, mensaje, datos from alertas where workspace_id = $1",
        [workspaceId],
      );
      const mensajes = await tx.query(
        "select * from agente_mensajes where workspace_id = $1",
        [workspaceId],
      );
      const idempotencia = await tx.query(
        "select * from idempotency_keys where workspace_id = $1",
        [workspaceId],
      );
      return {
        eventos: eventos.rows,
        alertas: alertas.rows,
        mensajes: mensajes.rows,
        idempotencia: idempotencia.rows,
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
      reclamo,
      cierre,
      todasTablas,
      cuerpoAlertas,
    });

    for (const prohibido of [
      marcadorProsa,
      marcadorRuta,
      marcadorQueryA,
      marcadorQueryR,
      marcadorQueryE,
      marcadorTool,
      nombreSensible,
      telefonoSensible,
      TELEFONO_FICTICIO,
    ]) {
      expect(todoSerializado).not.toContain(prohibido);
    }

    const fila = todasTablas.mensajes.find(
      (m: { id_proveedor: string }) => m.id_proveedor === idProveedor,
    );
    expect(fila.estado).toBe("respondido");
    expect(fila.hash_respuesta).toBe(
      createHash("sha256").update(formateada.texto, "utf8").digest("hex"),
    );
    expect(fila.enlaces).toEqual([{ kind: "inicio_rubro", key: claveAgua }]);
  });

  test("Class C: máquina de estados CAS (caída tras admisión → reclamo y respuesta única, carrera concurrente → 1 ganador, respondido → fallido rechazado)", async () => {
    const idCaida = "wamid.cas.caida.1";

    // 1. Worker 1 admite (`recibido`) y muere antes de reclamar ni responder
    const adm1 = await ejecutar({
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
        longitudTexto: 24,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("cas-admitir-caida"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(adm1.ok).toBe(true);
    expect(adm1.datos.duplicado).toBe(false);
    expect(adm1.datos.reclamable).toBe(true);

    // 2. Redelivery llega mientras sigue `recibido`: NO se trata como duplicado, ES reclamable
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
        longitudTexto: 24,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("cas-redelivery-reclamable"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(redelivery.ok).toBe(true);
    expect(redelivery.datos.duplicado).toBe(false);
    expect(redelivery.datos.reclamable).toBe(true);

    // 3. Dos workers intentan reclamar al mismo tiempo → exactamente 1 ganador
    const tokenA = randomUUID();
    const tokenB = randomUUID();
    const [ganadorO1, ganadorO2] = await Promise.all([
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
          longitudTexto: 24,
          enlaces: [],
          tokenReclamo: tokenA,
          arrendamientoMs: 60_000,
        },
        mode: "commit",
        idempotencyKey: llaveDePrueba("cas-carrera-a"),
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
          longitudTexto: 24,
          enlaces: [],
          tokenReclamo: tokenB,
          arrendamientoMs: 60_000,
        },
        mode: "commit",
        idempotencyKey: llaveDePrueba("cas-carrera-b"),
        usuario: { id: "agente", rol: "service_agent" },
      }),
    ]);

    const ganadores = [ganadorO1, ganadorO2].filter(
      (r) => r.ok && r.datos.reclamado === true,
    );
    const perdedores = [ganadorO1, ganadorO2].filter(
      (r) => !r.ok && r.decision === "bloqueado",
    );
    expect(ganadores).toHaveLength(1);
    expect(perdedores).toHaveLength(1);
    expect(perdedores[0].alertas[0]?.codigo).toBe("TRANSICION_NO_PERMITIDA");

    const tokenGanador = ganadorO1.ok ? tokenA : tokenB;

    // 4. Mientras el arrendamiento está vivo, otro redelivery SÍ se considera duplicado
    const mientrasVivo = await ejecutar({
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
        longitudTexto: 24,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("cas-arrendamiento-vivo"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(mientrasVivo.ok).toBe(true);
    expect(mientrasVivo.datos.duplicado).toBe(true);
    expect(mientrasVivo.datos.reclamable).toBe(false);

    // 5. M4: saltar `enviando` (`en_proceso` → `respondido` directo) queda RECHAZADO por CAS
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
        intencion: "consulta_publica",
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

    // 5b. Graba intención de envío `enviando` antes del proveedor, luego cierra en `respondido`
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
        intencion: "consulta_publica",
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
    expect(intencionEnv.datos.intencionEnvioRegistrada).toBe(true);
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
        intencion: "consulta_publica",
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
    expect(respondido.datos.estadoEntrega).toBe("respondido");

    // 6. Intentar sobrescribir `respondido` → `fallido` queda RECHAZADO por CAS SQL
    const sobrescribir = await ejecutar({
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
      idempotencyKey: llaveDePrueba("cas-sobrescribir-respondido"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(sobrescribir.ok).toBe(false);
    expect(sobrescribir.decision).toBe("bloqueado");
    expect(sobrescribir.alertas[0]?.codigo).toBe("TRANSICION_NO_PERMITIDA");

    // Confirmar en PostgreSQL que el estado sigue siendo `respondido`
    const estadoDb = await conLectura(async (tx) => {
      const r = await tx.query<{ estado: string }>(
        "select estado from agente_mensajes where workspace_id = $1 and id_proveedor = $2",
        [workspaceId, idCaida],
      );
      return r.rows[0]?.estado;
    });
    expect(estadoDb).toBe("respondido");

    // 7. Arrendamiento vencido (`en_proceso` que expiró) es reclamado por un worker de reemplazo
    const idVencido = "wamid.cas.vencido.1";
    await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_MAQUINA,
        idProveedor: idVencido,
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 12,
        enlaces: [],
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("cas-vencido-admitir"),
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
        idProveedor: idVencido,
        estadoEntrega: "en_proceso",
        intencion: "consulta_publica",
        longitudTexto: 12,
        enlaces: [],
        tokenReclamo: randomUUID(),
        arrendamientoMs: 100,
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("cas-vencido-reclamo-1"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    await Bun.sleep(150);

    const tokenReemplazo = randomUUID();
    const reclamo2 = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_MAQUINA,
        idProveedor: idVencido,
        estadoEntrega: "en_proceso",
        intencion: "consulta_publica",
        longitudTexto: 12,
        enlaces: [],
        tokenReclamo: tokenReemplazo,
        arrendamientoMs: 30_000,
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("cas-vencido-reclamo-2"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(reclamo2.ok).toBe(true);
    expect(reclamo2.datos.reclamado).toBe(true);
    expect(reclamo2.datos.intentos).toBe(2);

    // 8. M4: mensaje en `enviando` cuyo arrendamiento expira se cierra como `fallido` (`arrendamiento_expirado`)
    //    y un redelivery posterior NO lo reenvía (`duplicado: true`, `reclamable: false`)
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
    const envReg = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "saliente",
        rol: "publico",
        destinatarioHash: HASH_MAQUINA,
        idProveedor: idEnvExpirado,
        estadoEntrega: "enviando",
        intencion: "consulta_publica",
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
    expect(envReg.ok).toBe(true);
    await Bun.sleep(150);

    // Al llegar un redelivery, el barrido cierra el `enviando` vencido como `fallido` (`arrendamiento_expirado`)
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
    expect(trasExpirar.datos.estadoEntrega).toBe("fallido");
    expect(trasExpirar.datos.intencion).toBe("arrendamiento_expirado");
    expect(trasExpirar.datos.expiradosCerrados).toBeGreaterThanOrEqual(1);
  });

  test("migración 050 + 051: idempotente en re-ejecución y conserva filas previas de 050", async () => {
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

    // Re-ejecutar 050 y 051 sobre el esquema ya migrado con filas existentes es 100% idempotente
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

  test("cuota durable de 6 mensajes en ventana de 10 min, aviso único de límite y registro de mensaje antiguo (2020)", async () => {
    // Mensaje fechado en 2020: se registra en estado terminal `fallido` (`mensaje_antiguo`) sin abrir turno
    const antiguo = await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_DESTINATARIO,
        idProveedor: "wamid.antiguo.2020",
        estadoEntrega: "recibido",
        intencion: "mensaje_antiguo",
        longitudTexto: 15,
        enlaces: [],
        marcaProveedorMs: Date.UTC(2020, 0, 15, 12, 0, 0),
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("antiguo-2020"),
      usuario: { id: "agente", rol: "service_agent" },
    });
    expect(antiguo.ok).toBe(true);
    expect(antiguo.datos.estadoEntrega).toBe("fallido");
    expect(antiguo.datos.intencion).toBe("mensaje_antiguo");
    expect(antiguo.datos.reclamable).toBe(false);

    // 6 mensajes públicos pasan la cuota en ventana de 10 min
    for (let i = 1; i <= 6; i += 1) {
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
    }

    // #7: rechazado_limite con aviso único = true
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

    // #8: rechazado_limite con aviso único = false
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
    expect(octavo.datos.debeEnviarAvisoLimite).toBe(false);

    const espina = await conLectura((tx) => verificarEspina(tx, workspaceId));
    expect(espina.integra).toBe(true);
  });
});
