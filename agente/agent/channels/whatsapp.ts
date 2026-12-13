import { defineChannel, POST } from "eve/channels";
import { formatearRespuestaWhatsApp } from "../lib/enlaces";
import { construirAuthWhatsApp } from "../lib/permisos-sesion";
import {
  admitirMensajeWhatsApp,
  cerrarMensajeWhatsApp,
  enviarTextoKapso,
  extraerMensajesEntrantesKapso,
  hashDestinatario,
  mensajeRechazoLimiteTasa,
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
 * - Admite cada `idProveedor` de forma durable a través del kernel
 *   (`agente.mensaje` → tabla `agente_mensajes`): deduplicación, cuota por
 *   ventana deslizante de 10 minutos, aviso único de límite por ventana y
 *   estado terminal (`respondido` / `rechazado_limite` / `fallido`) sobreviven
 *   reinicios y múltiples workers sin estado en memoria.
 * - Nunca guarda texto del usuario ni del modelo en la traza ni números
 *   telefónicos crudos fuera de esta clausura efímera.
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

        // 1. Admisión durable en PostgreSQL vía kernel ANTES de admitir en eve.
        //    Un fallo de escritura se propaga como 503 para que Kapso reintente.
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
            const { texto: textoRechazo, enlaces: enlacesRechazo } =
              mensajeRechazoLimiteTasa(alcance, process.env);
            waitUntil(
              (async () => {
                const envio = await enviarTextoKapso({
                  destinoCrudo: destinoCrudoLocal,
                  texto: textoRechazo,
                  phoneNumberId: phoneNumberIdLocal,
                });
                const cierre = await cerrarMensajeWhatsApp({
                  rol,
                  destinatarioHash,
                  idProveedor: msg.idProveedor,
                  estadoEntrega: envio.ok ? "rechazado_limite" : "fallido",
                  intencion: envio.ok ? "limite_tasa" : "error_entrega",
                  longitudTexto: textoRechazo.length,
                  enlaces: enlacesRechazo,
                  idSalidaProveedor: envio.idProveedor ?? undefined,
                });
                if (!cierre.ok) {
                  console.error("agente.whatsapp.cierre_limite_fallido", {
                    idProveedor: msg.idProveedor,
                    status: cierre.status,
                  });
                }
              })(),
            );
          }
          continue;
        }

        const auth = construirAuthWhatsApp({
          destinatarioHash,
          alcance,
          rol,
        });

        let delivery: Awaited<ReturnType<ReturnType<typeof from>["send"]>>;
        try {
          delivery = await from(destinatarioHash).send(msg.texto, {
            auth,
            idempotencyKey: `wa:in:${msg.idProveedor}`,
          });
        } catch {
          erroresAdmision += 1;
          await cerrarMensajeWhatsApp({
            rol,
            destinatarioHash,
            idProveedor: msg.idProveedor,
            estadoEntrega: "fallido",
            intencion: "error_entrega",
            longitudTexto: 0,
            enlaces: [],
          });
          continue;
        }

        aceptados += 1;

        waitUntil(
          (async () => {
            try {
              const resultado = await delivery.result();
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
                });
                if (!cierreVacio.ok) {
                  console.error("agente.whatsapp.cierre_vacio_fallido", {
                    idProveedor: msg.idProveedor,
                    status: cierreVacio.status,
                  });
                }
                return;
              }

              const { texto: respuestaTexto, enlaces } =
                formatearRespuestaWhatsApp(
                  respuestaBruta,
                  alcance,
                  process.env,
                );
              const envio = await enviarTextoKapso({
                destinoCrudo: destinoCrudoLocal,
                texto: respuestaTexto,
                phoneNumberId: phoneNumberIdLocal,
              });

              const cierre = await cerrarMensajeWhatsApp({
                rol,
                destinatarioHash,
                idProveedor: msg.idProveedor,
                estadoEntrega: envio.ok ? "respondido" : "fallido",
                intencion: envio.ok ? intencionConsulta : "error_entrega",
                longitudTexto: respuestaTexto.length,
                enlaces: envio.ok ? enlaces : [],
                idSalidaProveedor: envio.idProveedor ?? undefined,
              });
              if (!cierre.ok) {
                console.error("agente.whatsapp.cierre_fallido", {
                  idProveedor: msg.idProveedor,
                  status: cierre.status,
                });
              }
            } catch {
              const cierreError = await cerrarMensajeWhatsApp({
                rol,
                destinatarioHash,
                idProveedor: msg.idProveedor,
                estadoEntrega: "fallido",
                intencion: "error_entrega",
                longitudTexto: 0,
                enlaces: [],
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
            erroresAdmision,
          },
          { status: 503 },
        );
      }

      return Response.json(
        { ok: true, aceptados, duplicados, limitados },
        { status: aceptados > 0 ? 202 : 200 },
      );
    }),
  ],
});
