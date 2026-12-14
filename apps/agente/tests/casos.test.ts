import { expect, spyOn, test } from "bun:test";
import {
  consultarCaso,
  prepararRespuestaCasoWhatsApp,
} from "../agent/lib/casos";
import { estadoAgente } from "../agent/lib/estado";
import { manejarInicioTurno } from "../agent/lib/limites";
import {
  crearEstadoInicial,
  type EstadoSesionAgente,
} from "../agent/lib/simulacion";
import { textoDeCasoEnEntrega } from "../agent/lib/turno-herramientas";
import { extraerMensajesEntrantesKapso } from "../agent/lib/whatsapp";
import {
  CASO_UNO_POR_MENSAJE,
  prepararCasoDelTurno,
} from "../agent/tools/preparar_caso";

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

test("el canal entrega el caso íntegro solo si el turno únicamente preparó ese caso", () => {
  const salida = (texto: string, sinCaso?: true) => ({
    herramienta: "preparar_caso",
    salida: sinCaso ? { texto, sinCaso } : { texto },
  });
  // Solo preparar_caso: el caso, no el aviso de una llamada posterior.
  expect(
    textoDeCasoEnEntrega([
      salida("No encontré la alerta", true),
      salida("Caso de la alerta A"),
      salida(CASO_UNO_POR_MENSAJE, true),
    ]),
  ).toBe("Caso de la alerta A");
  // Otra herramienta en el turno (p. ej. simular_accion con su enlace): la
  // respuesta del modelo, que lleva todo lo pedido.
  expect(
    textoDeCasoEnEntrega([
      salida("Caso de la alerta A"),
      { ok: true, enlace: "https://control-vivo.example/mesa/acciones" },
    ]),
  ).toBeUndefined();
  expect(
    textoDeCasoEnEntrega([
      salida("Caso de la alerta A"),
      { herramienta: "buscar_en_la_web", salida: { resultados: [] } },
    ]),
  ).toBeUndefined();
  // Sin caso en el turno: la respuesta del modelo.
  expect(
    textoDeCasoEnEntrega([salida("No encontré la alerta", true)]),
  ).toBeUndefined();
  expect(textoDeCasoEnEntrega([])).toBeUndefined();
});

test("un turno prepara un solo caso; una consulta fallida no gasta el turno", async () => {
  let estado: EstadoSesionAgente = crearEstadoInicial();
  const actualizarEstado = (
    fn: (s: EstadoSesionAgente) => EstadoSesionAgente,
  ) => {
    estado = fn(estado);
  };
  const estadoMock = spyOn(estadoAgente, "update").mockImplementation(
    actualizarEstado,
  );
  const pedidas: string[] = [];
  const http = {
    env: {
      CONTROL_VIVO_URL: "http://control-vivo.prueba",
      CONTROL_VIVO_AGENTE_TOKEN: "token-de-prueba",
    },
    fetchImpl: (async (url: string | URL | Request) => {
      const alerta = new URL(String(url)).searchParams.get("alerta") ?? "";
      pedidas.push(alerta);
      return alerta === "NO_EXISTE"
        ? Response.json(
            {
              error: { codigo: "CASO_NO_ENCONTRADO", mensaje: "No encontré." },
            },
            { status: 404 },
          )
        : Response.json({ texto: `Caso ${alerta}` });
    }) as typeof fetch,
  };
  try {
    for (let turno = 0; turno < 2; turno++) {
      await manejarInicioTurno({
        actualizarEstado,
        control: { end() {}, cancel() {} },
      });
      const antes = pedidas.length;
      expect(
        await prepararCasoDelTurno({ alerta: "NO_EXISTE" }, http),
      ).toMatchObject({ sinCaso: true });
      expect(await prepararCasoDelTurno({ alerta: "ALERTA_A" }, http)).toEqual({
        texto: "Caso ALERTA_A",
      });
      expect(await prepararCasoDelTurno({ alerta: "ALERTA_B" }, http)).toEqual({
        texto: CASO_UNO_POR_MENSAJE,
        sinCaso: true,
      });
      // La segunda alerta no se consultó.
      expect(pedidas.slice(antes)).toEqual(["NO_EXISTE", "ALERTA_A"]);
    }
    // Una consulta que lanza devuelve la reserva al turno.
    await manejarInicioTurno({
      actualizarEstado,
      control: { end() {}, cancel() {} },
    });
    const envQueFalla = new Proxy(
      {},
      {
        get() {
          throw new Error("configuración ilegible");
        },
      },
    ) as NodeJS.ProcessEnv;
    await expect(
      prepararCasoDelTurno({ alerta: "ALERTA_A" }, { env: envQueFalla }),
    ).rejects.toThrow("configuración ilegible");
    expect(estado.casosEnTurno ?? 0).toBe(0);
  } finally {
    estadoMock.mockRestore();
  }
});
