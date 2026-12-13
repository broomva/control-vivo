import { describe, expect, test } from "bun:test";
import type { ResultadoAccion } from "@control-vivo/ontology";
import { presentarResultado } from "./resultado";

const base: ResultadoAccion = {
  ok: true,
  actionId: "sistema.ping",
  mode: "commit",
  decision: "permitido",
  alertas: [],
  datos: {},
  eventoId: "85a7e9d4-33b1-4812-941a-62a447d72100",
  repetido: false,
};

describe("presentación de un resultado", () => {
  test("una entrada inválida en commit es su propio estado y no dice registrada", () => {
    const p = presentarResultado({
      ...base,
      ok: false,
      decision: "bloqueado",
      eventoId: null,
      error: { codigo: "ENTRADA_INVALIDA", mensaje: "nota: Too big" },
    });
    expect(p.estado).toBe("rechazada");
    if (p.estado === "rechazada") {
      expect(p.titulo).toContain("no se ejecutó");
      expect(p.codigo).toBe("ENTRADA_INVALIDA");
      expect(p.detalle).not.toContain("registrada");
      expect(p.detalle).not.toContain("confirmada");
      expect(p.detalle).toContain("no se registró");
    }
  });

  test("registrada solo cuando hay evento", () => {
    expect(presentarResultado(base).detalle).toContain(
      "registrada en la espina",
    );
    expect(
      presentarResultado({ ...base, eventoId: null }).detalle,
    ).not.toContain("registrada en");
    expect(
      presentarResultado({ ...base, mode: "simulate", eventoId: null }).detalle,
    ).toContain("simulación: nada se guardó");
  });

  test("un bloqueo de la regla se presenta como decisión, con o sin evento", () => {
    const conEvento = presentarResultado({
      ...base,
      ok: false,
      decision: "bloqueado",
    });
    expect(conEvento.estado).toBe("decidida");
    if (conEvento.estado === "decidida") {
      expect(conEvento.bloqueo).toContain("quedó registrado");
    }
    const simulado = presentarResultado({
      ...base,
      ok: false,
      decision: "bloqueado",
      mode: "simulate",
      eventoId: null,
    });
    if (simulado.estado === "decidida") {
      expect(simulado.bloqueo).not.toContain("registrado");
    }
  });
});
