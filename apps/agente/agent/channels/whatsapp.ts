import { randomUUID } from "node:crypto";
import { defineChannel, POST } from "eve/channels";
import { formatearRespuestaWhatsApp } from "../lib/enlaces";
import { construirAuthWhatsApp } from "../lib/permisos-sesion";
import {
  consumirClavesTurno,
  reiniciarClavesTurno,
} from "../lib/registro-enlaces-turno";
import {
  admitirMensajeWhatsApp,
  cerrarMensajeWhatsApp,
  enviarTextoKapso,
  esMensajeAntiguo,
  extraerMensajesEntrantesKapso,
  hashDestinatario,
  mensajeRechazoLimiteTasa,
  reclamarMensajeWhatsApp,
  resolverRolWhatsApp,
  verificarFirmaKapso,
} from "../lib/whatsapp";

/**
 * Canal personalizado de WhatsApp vía webhooks v2 de Kapso.
 *
 * Ruta única: `POST /eve/v1/whatsapp/webhook`
 * - Verifica `X-Webhook-Signature` sobre los bytes exactos del cuerpo HTTP
 *   (`request.arrayBuffer()`, HMAC-SHA256 hex en tiempo constante) antes de
 *   decodificar UTF-8. Sin firma válida responde 401.
 * - Ignora todo lo que no sea un mensaje entrante de texto.
 * - Mensajes con marca de tiempo más antigua que 24 h se registran en estado
 *   terminal `fallido` (`mensaje_antiguo`) y no se responden.
 * - Máquina de estados durable en PostgreSQL (`agente_mensajes` vía kernel):
 *   `recibido` → `en_proceso` (con arrendamiento que expira) → `respondido` /
 *   `fallido` / `rechazado_limite` (terminales inmutables por compare-and-set).
 *   Un redelivery tras caída de worker reclama y responde exactamente una vez.
 * - Ningún texto del usuario ni del modelo entra a URLs ni a la auditoría:
 *   solo pares `(kind, key)` validados por membresía en las lecturas del turno,
 *   longitud y SHA-256 de la respuesta.
 */
export default defineChannel({
  routes: [
    POST("/eve/v1/whatsapp/webhook", async (request, { from, waitUntil }) => {
      const bytesCrudos = new Uint8Array(await request.arrayBuffer());
      const firma = request.headers.get("x-webhook-signature");
      const secreto = process.env.KAPSO_WEBHOOK_SECRET;

      if (!verificarFirmaKapso(bytesCrudos, firma, secreto)) {
        return Response.json(
          { ok: false, error: "FIRMA_INVALIDA" },
          { status: 401 },
        );
      }

      let cuerpoCrudo: string;
      let cuerpoJson: unknown;
      try {
        cuerpoCrudo = new TextDecoder("utf-8", { fatal: true }).decode(
          bytesCrudos,
        );
        cuerpoJson = cuerpoCrudo ? (JSON.parse(cuerpoCrudo) as unknown) : null;
      } catch {
        return Response.json(
          { ok: false, error: "JSON_INVALIDO" },
          { status: 400 },
        );
      }

      const eventoCabecera = request.headers.get("x-webhook-event");
      const ahoraMs = Date.now();
      const entrantes = extraerMensajesEntrantesKapso(
        cuerpoJson,
        eventoCabecera,
        ahoraMs,
      );

      if (entrantes.length === 0) {
        return Response.json({ ok: true, ignorados: true }, { status: 200 });
      }

      const claveHash = process.env.CONTROL_VIVO_WA_HASH_KEY;
      if (!claveHash?.trim()) {
        return Response.json(
          { ok: false, error: "CONFIGURACION_HASH_FALTANTE" },
          { status: 500 },
        );
      }

      let aceptados = 0;
      let duplicados = 0;
      let limitados = 0;
      let antiguos = 0;
      let erroresAdmision = 0;

      for (const msg of entrantes) {
        const destinatarioHash = hashDestinatario(
          msg.remitenteCrudo,
          claveHash,
        );
        if (!destinatarioHash) {
          continue;
        }

        const { alcance, rol } = resolverRolWhatsApp(
          destinatarioHash,
          process.env,
        );
        const intencionConsulta =
          alcance === "publico" ? "consulta_publica" : "consulta_mesa";

        // 0. Mensajes entrantes más antiguos que la ventana de 24 horas: se
        //    registran de forma auditable en estado terminal y no se responden.
        if (esMensajeAntiguo(msg.marcaProveedorMs, ahoraMs)) {
          const regAntiguo = await admitirMensajeWhatsApp({
            rol,
            destinatarioHash,
            idProveedor: msg.idProveedor,
            intencion: "mensaje_antiguo",
            longitudTexto: msg.texto.length,
            marcaProveedorMs: msg.marcaProveedorMs,
          });
          if (!regAntiguo.ok) {
            erroresAdmision += 1;
            continue;
          }
          if (regAntiguo.duplicado) {
            duplicados += 1;
          } else {
            antiguos += 1;
          }
          continue;
        }

        // 1. Admisión durable en `agente_mensajes` vía kernel antes de admitir en eve.
        const admision = await admitirMensajeWhatsApp({
          rol,
          destinatarioHash,
          idProveedor: msg.idProveedor,
          intencion: intencionConsulta,
          longitudTexto: msg.texto.length,
          marcaProveedorMs: msg.marcaProveedorMs,
        });

        if (!admision.ok) {
          erroresAdmision += 1;
          continue;
        }

        if (admision.duplicado) {
          duplicados += 1;
          continue;
        }

        // El número crudo vive únicamente en esta variable local para la entrega
        // HTTP hacia Kapso; jamás entra a auth, sesión, logs, modelo ni espina.
        const destinoCrudoLocal = msg.remitenteCrudo;
        const phoneNumberIdLocal = msg.phoneNumberId;

        if (!admision.permitidoPorCuota) {
          limitados += 1;
          if (admision.debeEnviarAvisoLimite) {
            const rechazo = mensajeRechazoLimiteTasa(alcance, process.env);
            waitUntil(
              (async () => {
                const envio = await enviarTextoKapso({
                  destinoCrudo: destinoCrudoLocal,
                  texto: rechazo.texto,
                  phoneNumberId: phoneNumberIdLocal,
                });
                if (!envio.ok) {
                  console.error("agente.whatsapp.aviso_limite_fallido", {
                    idProveedor: msg.idProveedor,
                    status: envio.status,
                  });
                }
              })(),
            );
          }
          continue;
        }

        // 2. Reclamo con arrendamiento `en_proceso` (CAS en SQL). Si otro worker
        //    ganó el reclamo concurrente, se trata como duplicado sin duplicar envío.
        const tokenReclamo = randomUUID();
        const reclamo = await reclamarMensajeWhatsApp({
          rol,
          destinatarioHash,
          idProveedor: msg.idProveedor,
          intencion: intencionConsulta,
          longitudTexto: msg.texto.length,
          tokenReclamo,
        });

        if (!reclamo.ok) {
          erroresAdmision += 1;
          continue;
        }
        if (!reclamo.reclamado) {
          duplicados += 1;
          continue;
        }

        const auth = construirAuthWhatsApp({
          destinatarioHash,
          alcance,
          rol,
        });

        reiniciarClavesTurno(destinatarioHash);

        let delivery: Awaited<ReturnType<ReturnType<typeof from>["send"]>>;
        try {
          delivery = await from(destinatarioHash).send(msg.texto, {
            auth,
            idempotencyKey: `wa:in:${msg.idProveedor}:${tokenReclamo}`,
          });
        } catch {
          consumirClavesTurno(destinatarioHash);
          erroresAdmision += 1;
          await cerrarMensajeWhatsApp({
            rol,
            destinatarioHash,
            idProveedor: msg.idProveedor,
            estadoEntrega: "fallido",
            intencion: "error_entrega",
            longitudTexto: 0,
            enlaces: [],
            tokenReclamo,
          });
          continue;
        }

        aceptados += 1;

        waitUntil(
          (async () => {
            try {
              const resultado = await delivery.result();
              const conjuntoTurno = consumirClavesTurno(destinatarioHash);
              const respuestaBruta = resultado.reply?.trim();
              if (!respuestaBruta) {
                const cierreVacio = await cerrarMensajeWhatsApp({
                  rol,
                  destinatarioHash,
                  idProveedor: msg.idProveedor,
                  estadoEntrega: "fallido",
                  intencion: "sin_respuesta",
                  longitudTexto: 0,
                  enlaces: [],
                  tokenReclamo,
                });
                if (!cierreVacio.ok) {
                  console.error("agente.whatsapp.cierre_vacio_fallido", {
                    idProveedor: msg.idProveedor,
                    status: cierreVacio.status,
                  });
                }
                return;
              }

              const formateada = formatearRespuestaWhatsApp(
                respuestaBruta,
                alcance,
                { conjunto: conjuntoTurno, env: process.env },
              );
              const envio = await enviarTextoKapso({
                destinoCrudo: destinoCrudoLocal,
                texto: formateada.texto,
                phoneNumberId: phoneNumberIdLocal,
              });

              const cierre = await cerrarMensajeWhatsApp({
                rol,
                destinatarioHash,
                idProveedor: msg.idProveedor,
                estadoEntrega: envio.ok ? "respondido" : "fallido",
                intencion: envio.ok ? intencionConsulta : "error_entrega",
                longitudTexto: formateada.longitudTexto,
                hashRespuesta: formateada.hashRespuesta,
                enlaces: envio.ok ? formateada.paresAuditables : [],
                idSalidaProveedor: envio.idProveedor ?? undefined,
                tokenReclamo,
              });
              if (!cierre.ok) {
                console.error("agente.whatsapp.cierre_fallido", {
                  idProveedor: msg.idProveedor,
                  status: cierre.status,
                });
              }
            } catch {
              consumirClavesTurno(destinatarioHash);
              const cierreError = await cerrarMensajeWhatsApp({
                rol,
                destinatarioHash,
                idProveedor: msg.idProveedor,
                estadoEntrega: "fallido",
                intencion: "error_entrega",
                longitudTexto: 0,
                enlaces: [],
                tokenReclamo,
              });
              if (!cierreError.ok) {
                console.error("agente.whatsapp.cierre_error_fallido", {
                  idProveedor: msg.idProveedor,
                  status: cierreError.status,
                });
              }
            }
          })(),
        );
      }

      if (erroresAdmision > 0) {
        return Response.json(
          {
            ok: false,
            error: "ADMISION_FALLIDA",
            aceptados,
            duplicados,
            limitados,
            antiguos,
            erroresAdmision,
          },
          { status: 503 },
        );
      }

      return Response.json(
        { ok: true, aceptados, duplicados, limitados, antiguos },
        { status: aceptados > 0 ? 202 : 200 },
      );
    }),
  ],
});
