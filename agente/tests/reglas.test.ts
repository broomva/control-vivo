import { describe, expect, test } from "bun:test";
import { construirCabeceras, urlBaseControlVivo } from "../agent/lib/cliente";
import {
  huellaAccion,
  jsonCanonico,
  type SimulacionRegistrada,
  validarConfirmacion,
} from "../agent/lib/simulacion";

describe("cliente HTTP del agente", () => {
  test("envía siempre el rol service_agent y nunca otro rol", () => {
    const cabeceras = construirCabeceras({}, true);
    expect(cabeceras["x-demo-rol"]).toBe("service_agent");
    expect(cabeceras["content-type"]).toBe("application/json");
    expect(cabeceras.authorization).toBeUndefined();
  });

  test("incluye workspace y token de servicio solo cuando están configurados", () => {
    const tokenPrueba = ["tok", "servicio", "demo"].join("-");
    const cabeceras = construirCabeceras(
      {
        CONTROL_VIVO_WORKSPACE_ID: "11111111-1111-4111-8111-111111111111",
        CONTROL_VIVO_AGENT_TOKEN: tokenPrueba,
      },
      false,
    );
    expect(cabeceras["x-demo-rol"]).toBe("service_agent");
    expect(cabeceras["x-workspace-id"]).toBe(
      "11111111-1111-4111-8111-111111111111",
    );
    expect(cabeceras.authorization).toBe(`Bearer ${tokenPrueba}`);
    expect(cabeceras["x-service-agent-token"]).toBe(tokenPrueba);
  });

  test("normaliza CONTROL_VIVO_URL quitando barras finales", () => {
    expect(
      urlBaseControlVivo({
        CONTROL_VIVO_URL: "https://control-vivo.example.com///",
      }),
    ).toBe("https://control-vivo.example.com");
    expect(urlBaseControlVivo({})).toBe("http://127.0.0.1:3000");
  });
});

describe("guarda de simulación previa a confirmación", () => {
  test("la huella es estable ante distinto orden de llaves", () => {
    const a = huellaAccion("agente.nota", {
      origen: "consulta",
      resumen: "Prueba",
      alertasRevisadas: 2,
    });
    const b = huellaAccion("agente.nota", {
      alertasRevisadas: 2,
      resumen: "Prueba",
      origen: "consulta",
    });
    expect(a).toBe(b);
    expect(jsonCanonico({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
  });

  test("rechaza confirmar sin simulación previa", () => {
    const res = validarConfirmacion({}, "agente.nota", {
      origen: "consulta",
      resumen: "Sin simular",
    });
    expect(res.permitido).toBe(false);
    if (!res.permitido) {
      expect(res.codigo).toBe("SIMULACION_REQUERIDA");
    }
  });

  test("rechaza confirmar si la simulación previa fue bloqueada", () => {
    const payload = { nota: "bloqueada" };
    const huella = huellaAccion("sistema.ping", payload);
    const registro: Record<string, SimulacionRegistrada> = {
      [huella]: {
        huella,
        actionId: "sistema.ping",
        ok: false,
        status: 409,
        decision: "bloqueado",
        alertas: [{ nivel: "bloqueo", codigo: "CUPO_EXCEDIDO" }],
        simuladoEn: "2026-12-12T18:00:00.000Z",
      },
    };
    const res = validarConfirmacion(registro, "sistema.ping", payload);
    expect(res.permitido).toBe(false);
    if (!res.permitido) {
      expect(res.codigo).toBe("SIMULACION_BLOQUEADA");
    }
  });

  test("permite confirmar solo si el mismo payload fue simulado sin bloqueo, y rechaza alteraciones", () => {
    const payloadOriginal = {
      origen: "documento",
      resumen: "Factura verificada",
      alertasRevisadas: 0,
    };
    const huella = huellaAccion("agente.nota", payloadOriginal);
    const registro: Record<string, SimulacionRegistrada> = {
      [huella]: {
        huella,
        actionId: "agente.nota",
        ok: true,
        status: 200,
        decision: "permitido",
        alertas: [],
        simuladoEn: "2026-12-12T18:00:00.000Z",
      },
    };

    const okMismoPayload = validarConfirmacion(registro, "agente.nota", {
      alertasRevisadas: 0,
      resumen: "Factura verificada",
      origen: "documento",
    });
    expect(okMismoPayload.permitido).toBe(true);

    const payloadAlterado = validarConfirmacion(registro, "agente.nota", {
      origen: "documento",
      resumen: "Factura alterada",
      alertasRevisadas: 0,
    });
    expect(payloadAlterado.permitido).toBe(false);
    if (!payloadAlterado.permitido) {
      expect(payloadAlterado.codigo).toBe("SIMULACION_REQUERIDA");
    }
  });
});
