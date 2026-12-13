import { describe, expect, test } from "bun:test";
import { modeloClasificador } from "../agent/lib/clasificador";

describe("modelo del clasificador de WhatsApp", () => {
  test("por defecto usa Sonnet 5.5", () => {
    expect(modeloClasificador({})).toBe("claude-sonnet-5-5");
    expect(modeloClasificador({ CONTROL_VIVO_AGENTE_MODELO: "  " })).toBe(
      "claude-sonnet-5-5",
    );
  });

  test("respeta la variable propia y luego la del agente", () => {
    expect(
      modeloClasificador({
        CONTROL_VIVO_AGENTE_MODELO_CLASIFICADOR: "modelo-a",
        CONTROL_VIVO_AGENTE_MODELO: "modelo-b",
      }),
    ).toBe("modelo-a");
    expect(modeloClasificador({ CONTROL_VIVO_AGENTE_MODELO: "modelo-b" })).toBe(
      "modelo-b",
    );
  });
});
