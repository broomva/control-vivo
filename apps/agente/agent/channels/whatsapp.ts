import { randomUUID } from "node:crypto";
import { defineChannel, POST } from "eve/channels";
import { esPedidoCaso, prepararRespuestaCasoWhatsApp } from "../lib/casos";
import { clasificarMensajeWhatsApp } from "../lib/clasificador";
import { sanearTextoEntranteParaSesion } from "../lib/memoria-privacidad";
import {
  construirAuthWhatsApp,
  construirClaveSesionWhatsApp,
} from "../lib/permisos-sesion";
import { recibirPersonal } from "../lib/personal";
import { extraerResultadosHerramientasDeEntrega } from "../lib/turno-herramientas";
import {
  admitirMensajeWhatsApp,
  cerrarMensajeWhatsApp,
  type EnlaceAgente,
  enviarTextoKapso,
  esMensajeAntiguo,
  espacioOperativoConfigurado,
  extraerMensajesEntrantesKapso,
  hashDestinatario,
  type IntencionMensajeWhatsApp,
  mensajeRechazoLimiteTasa,
  obtenerCatalogoWhatsApp,
  prepararEnvioConversacionalWhatsApp,
  prepararEnvioWhatsApp,
  type RolWhatsApp,
  reclamarMensajeWhatsApp,
  resolverRolWhatsApp,
  verificarConfiguracionFuncionariosWhatsApp,
  verificarFirmaKapso,
} from "../lib/whatsapp";

const WORKSPACE_POR_DEFECTO = "publico";

// Advierte al arrancar si hay funcionarios configurados contra un espacio ausente o WORKSPACE_DEMO.
verificarConfiguracionFuncionariosWhatsApp(process.env);

interface EnvioListo {
  partes: string[];
  intencionEfectiva: IntencionMensajeWhatsApp;
  longitudTexto: number;
  hashRespuesta: string;
  enlaces: EnlaceAgente[];
}

/**
 * Ruta de respaldo únicamente para presupuesto diario agotado, error del modelo
 * o rechazo de la guarda de salida: usa el clasificador cerrado y el
 * renderizador de plantillas del servidor (`POST /api/agente/envio`).
 */
async function prepararRespaldoPlantilla(params: {
  rol: RolWhatsApp;
  idProveedor: string;
  tokenReclamo: string;
  textoUsuario: string;
  permitirModeloClasificador: boolean;
}): Promise<
  | { estado: "listo"; envio: EnvioListo }
  | { estado: "abortar_silencioso" }
  | { estado: "error" }
> {
  const cat = await obtenerCatalogoWhatsApp(params.rol);
  if (!cat.ok || !cat.catalogo) {
    return { estado: "error" };
  }
  const clasificacion = await clasificarMensajeWhatsApp(
    params.textoUsuario,
    cat.catalogo,
    { permitirModelo: params.permitirModeloClasificador },
  );
  const preparado = await prepararEnvioWhatsApp({
    idProveedor: params.idProveedor,
    tokenReclamo: params.tokenReclamo,
    plan: clasificacion.plan,
    usoModelo: clasificacion.usoModelo,
  });
  if (preparado.conflicto409 || preparado.sinUrlPublica503) {
    return { estado: "abortar_silencioso" };
  }
  if (!preparado.ok || !preparado.datos) {
    return { estado: "error" };
  }
  return {
    estado: "listo",
    envio: {
      partes: [preparado.datos.cuerpo],
      intencionEfectiva: preparado.datos.intencionEfectiva,
      longitudTexto: preparado.datos.longitudTexto,
      hashRespuesta: preparado.datos.hashRespuesta,
      enlaces: preparado.datos.enlaces,
    },
  };
}

/**
 * Canal personalizado de WhatsApp vía webhooks v2 de Kapso.
 *
 * Transporte y auditoría conservados intactos:
 * - Firma HMAC-SHA256 sobre bytes exactos del cuerpo HTTP (`401`).
 * - Parseo UTF-8/JSON (`400`), rechazo de mensajes > 24 h o sin marca temporal válida (`fallido` / `mensaje_antiguo`).
 * - Admisión durable, deduplicación, `repetido`, cuota 10 min (solo mensajes aceptados)
 *   y presupuesto diario de turnos de modelo en `agente_mensajes` (200/día por
 *   espacio de trabajo y 25/día por persona, solo metadatos).
 * - Reclamo `en_proceso` por CAS y `enviando` antes de llamar a Kapso.
 *
 * Camino principal (agente conversacional `eve` siempre activo):
 * - Una sesión durable de `eve` por persona, alcance y rol (`from(claveSesion)`),
 *   con `auth` fijado exclusivamente por el canal (`kapso-whatsapp`, `waScope`,
 *   `waRol`, `workspaceId`) y texto entrante saneado de teléfonos/documentos/tokens
 *   antes de persistirse en la sesión. Si un número se degrada de funcionario a
 *   público, cambia su clave de sesión y su ámbito de memoria.
 * - Evidencia de herramientas extraída sin estado desde `delivery.stream()` (`call.settled`),
 *   segura entre múltiples workers serverless.
 * - Guarda de salida en el servidor (`POST /api/agente/envio-conversacional`):
 *   si rechaza (`422`), falla el modelo o se agota el presupuesto,
 *   cae al respaldo de plantilla (`POST /api/agente/envio`).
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

      const workspaceOperativo = espacioOperativoConfigurado(process.env);
      const workspaceIdCanal = workspaceOperativo ?? WORKSPACE_POR_DEFECTO;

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

        const resuelto = resolverRolWhatsApp(destinatarioHash, process.env);
        let alcance = resuelto.alcance;
        let rol = resuelto.rol;
        if (alcance === "funcionario" && !workspaceOperativo) {
          console.warn("agente.whatsapp.funcionario_degradado_sin_espacio", {
            motivo:
              "CONTROL_VIVO_AGENTE_WORKSPACE ausente o igual a WORKSPACE_DEMO; se asigna alcance público explícito.",
          });
          alcance = "publico";
          rol = "publico";
        }
        const intencionInicial =
          alcance === "publico" ? "consulta_publica" : "consulta_mesa";

        // 0. Mensajes entrantes sin marca válida o mayores a 24 horas → terminal `fallido` (`mensaje_antiguo`).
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
          // El límite de conversación nunca impide retirar la delegación.
          if (
            alcance === "funcionario" &&
            msg.texto.trim().toLowerCase() === "/mesa reactivo"
          ) {
            await recibirPersonal(
              construirAuthWhatsApp({
                destinatarioHash,
                alcance,
                rol,
                workspaceId: workspaceIdCanal,
              }),
              "/mesa reactivo",
              msg.idProveedor,
              ahoraMs,
            );
          }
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
        const textoSeguroParaSesion = sanearTextoEntranteParaSesion(msg.texto);

        waitUntil(
          (async () => {
            try {
              let envioListo: EnvioListo | null = null;
              let abortarSilencioso = false;

              const auth = construirAuthWhatsApp({
                destinatarioHash,
                alcance,
                rol,
                workspaceId: workspaceIdCanal,
              });
              const personal =
                alcance === "funcionario"
                  ? await recibirPersonal(
                      auth,
                      textoSeguroParaSesion,
                      msg.idProveedor,
                      ahoraMs,
                    )
                  : null;
              const pedidoCaso = esPedidoCaso(msg.texto, alcance);
              if (personal?.respuesta) {
                const evaluacion = await prepararEnvioConversacionalWhatsApp({
                  idProveedor: msg.idProveedor,
                  tokenReclamo,
                  texto: personal.respuesta,
                  resultadosHerramientas: [],
                  usoModelo: false,
                });
                if (evaluacion.ok && evaluacion.datos)
                  envioListo = evaluacion.datos;
                abortarSilencioso =
                  evaluacion.conflicto409 || evaluacion.sinUrlPublica503;
              } else if (pedidoCaso) {
                const evaluacion = await prepararRespuestaCasoWhatsApp({
                  destinatarioHash,
                  respuestaA: msg.respuestaA,
                  citaInvalida: msg.citaInvalida,
                  idProveedor: msg.idProveedor,
                  tokenReclamo,
                });
                abortarSilencioso =
                  evaluacion.conflicto409 || evaluacion.sinUrlPublica503;
                if (evaluacion.ok && evaluacion.datos)
                  envioListo = evaluacion.datos;
              } else if (admision.presupuestoModeloDisponible) {
                const claveSesion = construirClaveSesionWhatsApp({
                  workspaceId: workspaceIdCanal,
                  destinatarioHash,
                  alcance,
                  rol,
                });

                try {
                  let entradaModelo = personal?.contexto
                    ? `[${personal.contexto}]\n${textoSeguroParaSesion}`
                    : textoSeguroParaSesion;
                  let evidencia: unknown[] = [];
                  for (const intento of [1, 2]) {
                    const entrega = await from(claveSesion).send(
                      entradaModelo,
                      {
                        auth,
                        idempotencyKey: `wa:in:${msg.idProveedor}:${tokenReclamo}:${intento}`,
                      },
                    );
                    const [herramientas, resultado] = await Promise.all([
                      extraerResultadosHerramientasDeEntrega(
                        entrega,
                        destinatarioHash,
                      ),
                      entrega.result(),
                    ]);
                    const texto = resultado.reply?.trim();
                    if (!texto) break;
                    evidencia = [...evidencia, ...herramientas].slice(-40);
                    const evaluacion =
                      await prepararEnvioConversacionalWhatsApp({
                        idProveedor: msg.idProveedor,
                        tokenReclamo,
                        texto,
                        resultadosHerramientas: evidencia,
                        usoModelo: true,
                      });
                    if (
                      evaluacion.conflicto409 ||
                      evaluacion.sinUrlPublica503
                    ) {
                      abortarSilencioso = true;
                      break;
                    }
                    if (evaluacion.ok && evaluacion.datos) {
                      envioListo = evaluacion.datos;
                      break;
                    }
                    if (
                      !evaluacion.guardaRechazada422 ||
                      !evaluacion.notaCorreccion
                    )
                      break;
                    if (
                      esMensajeAntiguo(msg.marcaProveedorMs) ||
                      (evaluacion.reintentoHasta !== undefined &&
                        Date.now() >= evaluacion.reintentoHasta)
                    ) {
                      abortarSilencioso = true;
                      break;
                    }
                    if (intento === 2 || !evaluacion.reintentoHasta) break;
                    entradaModelo = evaluacion.notaCorreccion;
                  }
                } catch {
                  // Error del modelo o de la sesión → cae al respaldo de plantilla.
                }
              }

              if (abortarSilencioso) {
                return;
              }

              // Respaldo (presupuesto agotado, error del modelo o rechazo de la guarda).
              if (!envioListo) {
                const respaldo = await prepararRespaldoPlantilla({
                  rol,
                  idProveedor: msg.idProveedor,
                  tokenReclamo,
                  textoUsuario: textoSeguroParaSesion,
                  permitirModeloClasificador: false,
                });
                if (respaldo.estado === "abortar_silencioso") {
                  return;
                }
                if (respaldo.estado === "listo") {
                  envioListo = respaldo.envio;
                }
              }

              if (!envioListo || envioListo.partes.length === 0) {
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

              // Enviar cada parte a Kapso en orden (ya existe el registro `enviando`).
              let estadoFinal: "respondido" | "fallido" | "entrega_incierta" =
                "respondido";
              let ultimoIdSalida: string | undefined;

              for (let i = 0; i < envioListo.partes.length; i++) {
                const envio = await enviarTextoKapso({
                  destinoCrudo: destinoCrudoLocal,
                  texto: envioListo.partes[i],
                  phoneNumberId: phoneNumberIdLocal,
                });
                if (envio.estado === "enviado") {
                  if (envio.idProveedor) ultimoIdSalida = envio.idProveedor;
                  continue;
                }
                estadoFinal =
                  i > 0 || envio.estado === "incierto"
                    ? "entrega_incierta"
                    : "fallido";
                break;
              }

              const cierre = await cerrarMensajeWhatsApp({
                rol,
                destinatarioHash,
                idProveedor: msg.idProveedor,
                estadoEntrega: estadoFinal,
                intencion:
                  estadoFinal === "respondido"
                    ? envioListo.intencionEfectiva
                    : "error_entrega",
                longitudTexto: envioListo.longitudTexto,
                hashRespuesta: envioListo.hashRespuesta,
                enlaces: estadoFinal === "respondido" ? envioListo.enlaces : [],
                idSalidaProveedor: ultimoIdSalida,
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
