import { leerLectura, type OpcionesHttp } from "./cliente";
import { prepararEnvioConversacionalWhatsApp } from "./whatsapp";

export interface CasoLeido {
  texto: string;
  aviso?: string;
  id?: string;
  urlSecop?: string;
  hecho?: string;
}

export async function consultarCaso(
  filtro:
    | { alerta?: string; contrato?: string }
    | {
        destinatarioHash: string;
        respuestaA?: string;
      },
  http: OpcionesHttp = {},
) {
  return leerLectura<CasoLeido>("/api/agente/caso", filtro, http);
}

export function esPedidoCaso(
  texto: string,
  alcance: "publico" | "funcionario",
) {
  return alcance === "funcionario" && /^caso$/i.test(texto.trim());
}

export async function prepararRespuestaCasoWhatsApp(
  params: {
    destinatarioHash: string;
    respuestaA?: string;
    idProveedor: string;
    tokenReclamo: string;
  },
  http: OpcionesHttp = {},
) {
  const resultado = await consultarCaso(
    {
      destinatarioHash: params.destinatarioHash,
      respuestaA: params.respuestaA,
    },
    http,
  );
  const caso = resultado.ok && resultado.datos?.texto ? resultado.datos : null;
  return prepararEnvioConversacionalWhatsApp({
    idProveedor: params.idProveedor,
    tokenReclamo: params.tokenReclamo,
    texto:
      caso?.texto ??
      (resultado.status === 404
        ? "No encontré un aviso reciente para este chat. Responde citando el aviso, o indícame la alerta de la Mesa o el contrato SECOP para preparar el caso."
        : "No pude preparar el caso en este momento. Revisa la alerta en la Mesa."),
    resultadosHerramientas: caso
      ? [{ herramienta: "preparar_caso", salida: caso }]
      : [],
    usoModelo: false,
    http,
  });
}
