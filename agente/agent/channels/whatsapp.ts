import { defineChannel, POST } from "eve/channels";
import { construirAuthWhatsApp } from "../lib/permisos-sesion";
import {
  enviarTextoKapso,
  extraerEnlacesDeTexto,
  extraerMensajesEntrantesKapso,
  garantizarEnlaceEnRespuesta,
  hashDestinatario,
  limitadorTasaWa,
  mensajeRechazoLimiteTasa,
  mensajesVistosWa,
  registrarMensajeEnEspina,
  resolverRolWhatsApp,
  ventana24hWa,
  verificarFirmaKapso,
} from "../lib/whatsapp";

/**
 * Canal personalizado de WhatsApp vía webhooks v2 de Kapso.
 *
 * Ruta única: `POST /eve/v1/whatsapp/webhook`
 * - Verifica `X-Webhook-Signature` (HMAC-SHA256 hex sobre el cuerpo crudo,
 *   comparación en tiempo constante). Sin firma válida responde 401.
 * - Ignora todo lo que no sea un mensaje entrante de texto.
 * - Idempotente por id de mensaje del proveedor (redelivery no hace nada).
 * - Direcciona sesiones solo por hash HMAC del teléfono; el número crudo
 *   permanece únicamente en la clausura en memoria para responder vía Kapso y
 *   nunca entra a logs, estado de sesión, el modelo ni Control Vivo.
 */
export default defineChannel({
  routes: [
    POST("/eve/v1/whatsapp/webhook", async (request, { from, waitUntil }) => {
      const cuerpoCrudo = await request.text();
      const firma = request.headers.get("x-webhook-signature");
      const secreto = process.env.KAPSO_WEBHOOK_SECRET;

      if (!verificarFirmaKapso(cuerpoCrudo, firma, secreto)) {
        return Response.json(
          { ok: false, error: "FIRMA_INVALIDA" },
          { status: 401 },
        );
      }

      let cuerpoJson: unknown;
      try {
        cuerpoJson = cuerpoCrudo ? (JSON.parse(cuerpoCrudo) as unknown) : null;
      } catch {
        return Response.json(
          { ok: false, error: "JSON_INVALIDO" },
          { status: 400 },
        );
      }

      const eventoCabecera = request.headers.get("x-webhook-event");
      const entrantes = extraerMensajesEntrantesKapso(
        cuerpoJson,
        eventoCabecera,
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

      for (const msg of entrantes) {
        if (!mensajesVistosWa.registrarSiNuevo(msg.idProveedor)) {
          duplicados += 1;
          continue;
        }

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

        // Conservar la ventana de 24h solo en memoria del proceso para
        // funcionarios verificados (nunca en estado de sesión ni en la BD).
        if (alcance === "funcionario" && rol !== "publico") {
          ventana24hWa.registrarEntranteFuncionario(
            destinatarioHash,
            msg.remitenteCrudo,
            rol,
          );
        }

        const tasa = limitadorTasaWa.verificarYRegistrar(
          destinatarioHash,
          alcance,
        );

        // El número crudo vive únicamente en esta variable local para la entrega
        // HTTP hacia Kapso; jamás entra a auth, sesión, logs, modelo ni espina.
        const destinoCrudoLocal = msg.remitenteCrudo;
        const phoneNumberIdLocal = msg.phoneNumberId;

        if (!tasa.permitido) {
          limitados += 1;
          const textoRechazo = mensajeRechazoLimiteTasa(alcance, process.env);
          const enlacesRechazo = extraerEnlacesDeTexto(textoRechazo);
          waitUntil(
            (async () => {
              await registrarMensajeEnEspina({
                direccion: "entrante",
                rol,
                destinatarioHash,
                resumen: msg.texto,
                enlaces: [],
                idProveedor: msg.idProveedor,
                estadoEntrega: "limite_tasa",
              });
              const envio = await enviarTextoKapso({
                destinoCrudo: destinoCrudoLocal,
                texto: textoRechazo,
                phoneNumberId: phoneNumberIdLocal,
              });
              await registrarMensajeEnEspina({
                direccion: "saliente",
                rol,
                destinatarioHash,
                resumen: textoRechazo,
                enlaces: enlacesRechazo,
                idProveedor:
                  envio.idProveedor ?? `limite-tasa:${msg.idProveedor}`,
                estadoEntrega: envio.ok ? "limite_tasa" : "error_envio",
              });
            })(),
          );
          continue;
        }

        aceptados += 1;
        const auth = construirAuthWhatsApp({
          destinatarioHash,
          alcance,
          rol,
        });

        const delivery = await from(destinatarioHash).send(msg.texto, {
          auth,
          idempotencyKey: `wa:in:${msg.idProveedor}`,
        });

        waitUntil(
          (async () => {
            await registrarMensajeEnEspina({
              direccion: "entrante",
              rol,
              destinatarioHash,
              resumen: msg.texto,
              enlaces: [],
              idProveedor: msg.idProveedor,
              estadoEntrega: "recibido",
            });

            const resultado = await delivery.result();
            const respuestaBruta = resultado.reply?.trim();
            if (!respuestaBruta) {
              return;
            }

            const { texto: respuestaTexto, enlaces } =
              garantizarEnlaceEnRespuesta(respuestaBruta, alcance, process.env);
            const envio = await enviarTextoKapso({
              destinoCrudo: destinoCrudoLocal,
              texto: respuestaTexto,
              phoneNumberId: phoneNumberIdLocal,
            });

            await registrarMensajeEnEspina({
              direccion: "saliente",
              rol,
              destinatarioHash,
              resumen: respuestaTexto,
              enlaces,
              idProveedor: envio.idProveedor ?? `out:${delivery.deliveryId}`,
              estadoEntrega: envio.ok
                ? "enviado"
                : envio.fueraDeVentana24h
                  ? "fuera_de_ventana_24h"
                  : "error_envio",
            });
          })(),
        );
      }

      return Response.json(
        { ok: true, aceptados, duplicados, limitados },
        { status: aceptados > 0 ? 202 : 200 },
      );
    }),
  ],
});
