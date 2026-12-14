import { expect, test } from "bun:test";
import { consultarCaso } from "../agent/lib/casos";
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
