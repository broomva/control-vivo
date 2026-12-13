import { randomUUID } from "node:crypto";
import { defineChannel, POST } from "eve/channels";
import { clasificarMensajeWhatsApp } from "../lib/clasificador";
import {
  admitirMensajeWhatsApp,
  cerrarMensajeWhatsApp,
  enviarTextoKapso,
  esMensajeAntiguo,
  extraerMensajesEntrantesKapso,
  hashDestinatario,
  mensajeRechazoLimiteTasa,
  obtenerCatalogoWhatsApp,
  prepararEnvioWhatsApp,
  reclamarMensajeWhatsApp,
  resolverRolWhatsApp,
  verificarFirmaKapso,
} from "../lib/whatsapp";

/**
 * Canal personalizado de WhatsApp vía webhooks v2 de Kapso.
 *
 * Arquitectura: **el modelo entiende, el servidor habla**.
 * 1. Verifica `X-Webhook-Signature` sobre los bytes crudos exactos (`401`).
 * 2. Mensajes más antiguos que 24 h se cierran como `fallido` (`mensaje_antiguo`).
 * 3. Admisión durable en `agente_mensajes` vía kernel (`recibido` / cuota / presupuesto diario).
 * 4. Reclamo por CAS (`en_proceso`) con `tokenReclamo` único.
 * 5. Obtiene `GET /api/agente/catalogo?rol=` y clasifica el texto a un `Plan`
 *    cerrado (`clasificador.ts`: atajos deterministas sin LLM + clasificador
 *    estructurado sin herramientas). Cero prosa del modelo llega al usuario.
 * 6. Llama a `POST /api/agente/envio` (`{ idProveedor, tokenReclamo, plan, usoModelo }`):
 *    el servidor toma el rol de la fila admitida, ejecuta `responderAgente` en
 *    proceso y mueve `en_proceso → enviando` por CAS antes de devolver el cuerpo.
 *    Si el CAS pierde (`409`), el agente NO envía nada.
 * 7. Envía exactamente `cuerpo` a Kapso y cierra la traza en `respondido` (2xx),
 *    `fallido` (4xx) o `entrega_incierta` (5xx / red / timeout).
 */
export default defineChannel({
  routes: [
    POST("/eve/v1/whatsapp/webhook", async (request, { waitUntil }) => {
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
        const intencionInicial =
          alcance === "publico" ? "consulta_publica" : "consulta_mesa";

        // 0. Mensajes entrantes más antiguos que 24 horas → terminal `fallido` (`mensaje_antiguo`).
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

        // 1. Admisión durable en `agente_mensajes` vía kernel.
        const admision = await admitirMensajeWhatsApp({
          rol,
          destinatarioHash,
          idProveedor: msg.idProveedor,
          intencion: intencionInicial,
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

        const destinoCrudoLocal = msg.remitenteCrudo;
        const phoneNumberIdLocal = msg.phoneNumberId;

        if (!admision.permitidoPorCuota) {
          limitados += 1;
          if (admision.debeEnviarAvisoLimite) {
            const avisoLimite = mensajeRechazoLimiteTasa(alcance);
            waitUntil(
              (async () => {
                const envio = await enviarTextoKapso({
                  destinoCrudo: destinoCrudoLocal,
                  texto: avisoLimite,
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

        // 2. Reclamo `en_proceso` con arrendamiento único.
        const tokenReclamo = randomUUID();
        const reclamo = await reclamarMensajeWhatsApp({
          rol,
          destinatarioHash,
          idProveedor: msg.idProveedor,
          intencion: intencionInicial,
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

        aceptados += 1;

        waitUntil(
          (async () => {
            try {
              // 3. Catálogo cerrado del servidor para el rol.
              const cat = await obtenerCatalogoWhatsApp(rol);
              if (!cat.ok || !cat.catalogo) {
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
                return;
              }

              // 4. El modelo entiende (o atajo determinista sin LLM) → Plan cerrado.
              const clasificacion = await clasificarMensajeWhatsApp(
                msg.texto,
                cat.catalogo,
                { permitirModelo: admision.presupuestoModeloDisponible },
              );

              // 5. El servidor habla y ejecuta CAS `en_proceso → enviando` antes de Kapso.
              const preparado = await prepararEnvioWhatsApp({
                idProveedor: msg.idProveedor,
                tokenReclamo,
                plan: clasificacion.plan,
                usoModelo: clasificacion.usoModelo,
              });

              if (preparado.conflicto409 || preparado.sinUrlPublica503) {
                // CAS perdido (409) o 503 SIN_URL_PUBLICA (ya cerrado como `fallido` en el servidor): no enviar nada.
                return;
              }

              if (!preparado.ok || !preparado.datos) {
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
                return;
              }

              // 6. Enviar a Kapso exactamente el cuerpo renderizado por el servidor.
              const envio = await enviarTextoKapso({
                destinoCrudo: destinoCrudoLocal,
                texto: preparado.datos.cuerpo,
                phoneNumberId: phoneNumberIdLocal,
              });

              const estadoFinal =
                envio.estado === "enviado"
                  ? "respondido"
                  : envio.estado === "rechazado"
                    ? "fallido"
                    : "entrega_incierta";

              const cierre = await cerrarMensajeWhatsApp({
                rol,
                destinatarioHash,
                idProveedor: msg.idProveedor,
                estadoEntrega: estadoFinal,
                intencion:
                  estadoFinal === "respondido"
                    ? preparado.datos.intencionEfectiva
                    : "error_entrega",
                longitudTexto: preparado.datos.longitudTexto,
                hashRespuesta: preparado.datos.hashRespuesta,
                enlaces:
                  estadoFinal === "respondido" ? preparado.datos.enlaces : [],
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
