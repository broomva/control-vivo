import { expect, test } from "bun:test";
import { esquemaSolicitudEnvioConversacional } from "../../web/lib/agente-envio";
import { prepararCaso, textoCaso } from "../../web/lib/casos-control";
import {
  consultarCaso,
  prepararRespuestaCasoWhatsApp,
} from "../agent/lib/casos";
import {
  AVISO_CASOS_PENDIENTES,
  LIMITE_TEXTO_ENVIO,
  textoDeCasoEnEntrega,
} from "../agent/lib/turno-herramientas";
import { extraerMensajesEntrantesKapso } from "../agent/lib/whatsapp";

// El camino de una respuesta citada: el id del aviso que llega en
// message.context.id del webhook es el que consulta /api/agente/caso.
test("un CASO que cita un aviso lleva el id citado hasta la consulta del caso", async () => {
  const [mensaje] = extraerMensajesEntrantesKapso(
    {
      message: {
        id: "wamid.respuesta",
        from: "573000000000",
        type: "text",
        text: { body: "CASO" },
        timestamp: String(Math.floor(Date.now() / 1000)),
        context: { id: "wamid.aviso-citado" },
        kapso: { direction: "inbound" },
      },
      phone_number_id: "pnid_prueba",
    },
    "whatsapp.message.received",
  );
  expect(mensaje?.respuestaA).toBe("wamid.aviso-citado");

  let pedida: URL | null = null;
  await consultarCaso(
    { destinatarioHash: "a".repeat(64), respuestaA: mensaje?.respuestaA },
    {
      env: {
        CONTROL_VIVO_URL: "http://control-vivo.prueba",
        CONTROL_VIVO_AGENTE_TOKEN: "token-de-prueba",
      },
      fetchImpl: (async (url: string | URL | Request) => {
        pedida = new URL(String(url));
        return Response.json({ texto: "caso" });
      }) as typeof fetch,
    },
  );
  expect(pedida?.pathname).toBe("/api/agente/caso");
  expect(pedida?.searchParams.get("respuestaA")).toBe("wamid.aviso-citado");
});

// Una cita con un id que no sirve (vacío, no texto o demasiado largo) no se
// trata como «sin cita»: no consulta el último aviso.
test("un CASO que cita con un id inutilizable no cae al último aviso", async () => {
  for (const contexto of [
    { id: "   " },
    { id: 42 },
    { id: "w".repeat(161) },
    { from: "573000000000" },
  ]) {
    const [mensaje] = extraerMensajesEntrantesKapso(
      {
        message: {
          id: "wamid.respuesta-mala",
          from: "573000000000",
          type: "text",
          text: { body: "CASO" },
          timestamp: String(Math.floor(Date.now() / 1000)),
          context: contexto,
          kapso: { direction: "inbound" },
        },
        phone_number_id: "pnid_prueba",
      },
      "whatsapp.message.received",
    );
    expect(mensaje?.respuestaA).toBeUndefined();
    expect(mensaje?.citaInvalida).toBe(true);

    const pedidas: string[] = [];
    await prepararRespuestaCasoWhatsApp(
      {
        destinatarioHash: "a".repeat(64),
        respuestaA: mensaje?.respuestaA,
        citaInvalida: mensaje?.citaInvalida,
        idProveedor: "wamid.respuesta-mala",
        tokenReclamo: "token",
      },
      {
        env: {
          CONTROL_VIVO_URL: "http://control-vivo.prueba",
          CONTROL_VIVO_AGENTE_TOKEN: "token-de-prueba",
        },
        fetchImpl: (async (url: string | URL | Request) => {
          pedidas.push(new URL(String(url)).pathname);
          return Response.json({ texto: "caso de otra alerta" });
        }) as typeof fetch,
      },
    );
    expect(pedidas).not.toContain("/api/agente/caso");
  }
});

test("un mensaje reenviado, sin id citado, sigue siendo «sin cita»", () => {
  const [mensaje] = extraerMensajesEntrantesKapso(
    {
      message: {
        id: "wamid.reenviado",
        from: "573000000000",
        type: "text",
        text: { body: "CASO" },
        timestamp: String(Math.floor(Date.now() / 1000)),
        context: { forwarded: true },
        kapso: { direction: "inbound" },
      },
      phone_number_id: "pnid_prueba",
    },
    "whatsapp.message.received",
  );
  expect(mensaje?.respuestaA).toBeUndefined();
  expect(mensaje?.citaInvalida).toBeUndefined();
});

test("si el turno prepara dos casos, la respuesta lleva los dos", () => {
  const caso = (texto: string) => ({
    herramienta: "preparar_caso",
    salida: { texto },
  });
  expect(
    textoDeCasoEnEntrega([
      caso("Caso de la alerta A"),
      { herramienta: "buscar", salida: { texto: "otra cosa" } },
      caso("Caso de la alerta B"),
    ]),
  ).toBe("Caso de la alerta A\n\nCaso de la alerta B");
  // Dos alertas distintas con borradores idénticos: llegan las dos.
  expect(
    textoDeCasoEnEntrega([caso("Mismo borrador"), caso("Mismo borrador")]),
  ).toBe("Mismo borrador\n\nMismo borrador");
  expect(textoDeCasoEnEntrega([])).toBeUndefined();
});

test("si los casos del turno no caben en un envío, entran completos los que caben y el resto se avisa", () => {
  const caso = (montoFacturaCop: string) => ({
    herramienta: "preparar_caso",
    salida: {
      texto: textoCaso(
        prepararCaso({
          codigo: "FACTURA_DUPLICADA",
          datos: { montoFacturaCop },
        }),
      ),
    },
  });
  const primero = caso("2450000");
  const segundo = caso("4800000");
  const texto = textoDeCasoEnEntrega([primero, segundo]) ?? "";
  // Cada caso cabe solo, los dos juntos no.
  expect(primero.salida.texto.length).toBeLessThanOrEqual(LIMITE_TEXTO_ENVIO);
  expect(
    primero.salida.texto.length + segundo.salida.texto.length,
  ).toBeGreaterThan(LIMITE_TEXTO_ENVIO);
  // El envío conversacional real acepta el texto, con el primer caso completo y el aviso.
  expect(
    esquemaSolicitudEnvioConversacional.safeParse({
      idProveedor: "wamid.prueba",
      tokenReclamo: "reclamo-prueba",
      texto,
    }).success,
  ).toBe(true);
  expect(texto.startsWith(primero.salida.texto.trim())).toBe(true);
  expect(texto.endsWith(AVISO_CASOS_PENDIENTES)).toBe(true);
  expect(AVISO_CASOS_PENDIENTES).not.toMatch(/[0-9]/);
});
