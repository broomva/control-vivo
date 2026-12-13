import { expect, spyOn, test } from "bun:test";
import { estadoAgente } from "../agent/lib/estado";
import { manejarInicioTurno } from "../agent/lib/limites";
import { herramientaPermitidaParaAlcance } from "../agent/lib/permisos-sesion";
import {
  crearEstadoInicial,
  type EstadoSesionAgente,
} from "../agent/lib/simulacion";
import { extraerResultadosHerramientasDeEntrega } from "../agent/lib/turno-herramientas";
import { herramientaBuscarEnLaWeb } from "../agent/tools/buscar_en_la_web";

test("la búsqueda está disponible por alcance y reserva como máximo dos llamadas por turno", async () => {
  for (const alcance of [
    "whatsapp_publico",
    "whatsapp_funcionario",
    "interno",
  ] as const)
    expect(herramientaPermitidaParaAlcance("buscar_en_la_web", alcance)).toBe(
      true,
    );
  expect(herramientaPermitidaParaAlcance("buscar_en_la_web", "denegado")).toBe(
    false,
  );
  expect(
    herramientaPermitidaParaAlcance("buscar_en_la_web", "interno", true),
  ).toBe(false);
  let estado = crearEstadoInicial();
  const actualizarEstado = (
    fn: (s: EstadoSesionAgente) => EstadoSesionAgente,
  ) => {
    estado = fn(estado);
  };
  const estadoMock = spyOn(estadoAgente, "update").mockImplementation(
    actualizarEstado,
  );
  const fetchMock = spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({ resultados: [] }),
  );
  const tokenPrevio = process.env.CONTROL_VIVO_AGENTE_TOKEN;
  const token = crypto.randomUUID();
  process.env.CONTROL_VIVO_AGENTE_TOKEN = token;
  const ejecutar = herramientaBuscarEnLaWeb.execute as (input: {
    consulta: string;
  }) => Promise<unknown>;
  try {
    for (let turno = 0; turno < 2; turno++) {
      await manejarInicioTurno({
        actualizarEstado,
        control: { end() {}, cancel() {} },
      });
      for (let i = 0; i < 2; i++) {
        fetchMock.mockResolvedValueOnce(Response.json({ resultados: [] }));
        await ejecutar({ consulta: "cemento" });
      }
      await expect(ejecutar({ consulta: "cemento" })).rejects.toThrow(
        "LIMITE_BUSQUEDAS_TURNO",
      );
    }
    expect(fetchMock).toHaveBeenCalledTimes(4);
    for (const [ruta, opciones] of fetchMock.mock.calls) {
      expect(new URL(String(ruta)).pathname).toBe("/api/agente/buscar");
      expect(opciones?.method).toBe("POST");
      expect(
        new Headers(opciones?.headers).get("authorization") ===
          `Bearer ${token}`,
      ).toBe(true);
    }
  } finally {
    if (tokenPrevio === undefined) delete process.env.CONTROL_VIVO_AGENTE_TOKEN;
    else process.env.CONTROL_VIVO_AGENTE_TOKEN = tokenPrevio;
    fetchMock.mockRestore();
    estadoMock.mockRestore();
  }
});

test("atribuye evidencia solo a la llamada de búsqueda completada", async () => {
  const output = { resultados: [] };
  const resultados = await extraerResultadosHerramientasDeEntrega({
    async *stream() {
      yield {
        type: "call.requested",
        data: {
          callId: "a",
          capability: { kind: "tool", name: "buscar_en_la_web" },
        },
      };
      for (const callId of ["b", "a"])
        yield {
          type: "call.settled",
          data: { callId, outcome: "completed", output },
        };
    },
  });
  expect(resultados).toEqual([
    output,
    { herramienta: "buscar_en_la_web", salida: output },
  ]);
});
