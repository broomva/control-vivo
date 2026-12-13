import { afterEach, describe, expect, test } from "bun:test";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { evaluarGuardaSalida } from "../../web/lib/agente/guarda-salida";
import {
  construirAuthWhatsApp,
  HERRAMIENTAS_FUNCIONARIO,
  herramientaPermitidaParaAlcance,
} from "../agent/lib/permisos-sesion";
import priorizarAlertas from "../agent/tools/priorizar_alertas";

const fetchOriginal = globalThis.fetch;
const envOriginal = { ...process.env };

afterEach(() => {
  globalThis.fetch = fetchOriginal;
  for (const k of Object.keys(process.env)) {
    if (!(k in envOriginal)) delete process.env[k];
  }
  Object.assign(process.env, envOriginal);
});

describe("herramienta priorizar_alertas", () => {
  test("solo se expone a sesiones de funcionario e internas, nunca al alcance público", async () => {
    expect(HERRAMIENTAS_FUNCIONARIO).toContain("priorizar_alertas");
    expect(
      herramientaPermitidaParaAlcance("priorizar_alertas", "whatsapp_publico"),
    ).toBe(false);
    expect(
      herramientaPermitidaParaAlcance(
        "priorizar_alertas",
        "whatsapp_funcionario",
      ),
    ).toBe(true);

    const resolver = Reflect.get(priorizarAlertas, Symbol.for("eve.dynamic"));
    const hash = randomBytes(32).toString("hex");
    const ws = randomUUID();

    const authPublico = construirAuthWhatsApp({
      destinatarioHash: hash,
      alcance: "publico",
      rol: "publico",
      workspaceId: ws,
    });
    expect(
      await resolver({ session: { auth: { current: authPublico } } }),
    ).toBeNull();

    const authFuncionario = construirAuthWhatsApp({
      destinatarioHash: hash,
      alcance: "funcionario",
      rol: "auditor",
      workspaceId: ws,
    });
    expect(
      await resolver({ session: { auth: { current: authFuncionario } } }),
    ).toBeTruthy();
  });

  test("consulta /api/lecturas/prioridad, traduce códigos a etiquetas humanas y pasa la guarda de salida", async () => {
    const token = randomUUID();
    const ws = randomUUID();
    const urlBase = "https://control-vivo.example";
    process.env.CONTROL_VIVO_URL = urlBase;
    process.env.CONTROL_VIVO_AGENTE_TOKEN = token;
    process.env.CONTROL_VIVO_AGENTE_WORKSPACE = ws;

    let urlCapturada = "";
    let authCapturada = "";
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      urlCapturada = String(input);
      const headers = new Headers(init?.headers);
      authCapturada = headers.get("authorization") ?? "";
      return Response.json({
        alertas: [
          {
            id: randomUUID(),
            eventoId: null,
            actionId: "factura.registrar",
            nivel: "revision",
            codigo: "FACTURA_PARECIDA",
            mensaje: "Hay otra factura por igual valor en 7 días.",
            creadoEn: "2026-12-13T10:01:00.000Z",
            proveedorId: randomUUID(),
            proveedorNombre: "Suministros del Cauca SAS",
            montoCop: "15000000",
            puntaje: 103.5,
            partes: {
              severidadBase: 60,
              pesoAprendido: 1.4545,
              factorMonto: 1.186,
              montoCop: "15000000",
              prior: { a: 1, b: 1 },
              porRegla: {
                confirmadas: 7,
                descartadas: 2,
                resueltas: 9,
                precisionSuavizada: 0.7273,
                precisionPorcentaje: 72.7,
                peso: 1.4545,
              },
              porProveedor: null,
            },
            explicacion:
              "Este tipo de alerta se confirmó 7 de 9 veces en esta Mesa.",
          },
        ],
        total: 3,
        devueltas: 1,
        limite: 5,
        truncado: true,
        totalDesenlaces: 9,
        prior: { a: 1, b: 1 },
        consultadoEn: "2026-12-13T12:00:00.000Z",
      });
    }) as typeof fetch;

    const resolver = Reflect.get(priorizarAlertas, Symbol.for("eve.dynamic"));
    const authFuncionario = construirAuthWhatsApp({
      destinatarioHash: randomBytes(32).toString("hex"),
      alcance: "funcionario",
      rol: "auditor",
      workspaceId: ws,
    });
    const herramienta = await resolver({
      session: { auth: { current: authFuncionario } },
    });
    const resultado = await herramienta.execute({
      nivel: "revision",
      limite: 5,
    });

    expect(urlCapturada).toBe(
      `${urlBase}/api/lecturas/prioridad?nivel=revision&limite=5`,
    );
    expect(authCapturada).toBe(`Bearer ${token}`);
    expect(resultado.ok).toBe(true);
    expect(resultado.enlaceMesa).toBe(`${urlBase}/mesa/alertas`);
    expect(JSON.stringify(resultado.datos)).not.toContain("FACTURA_PARECIDA");
    expect(resultado.datos.alertas[0].regla).toContain("Otra factura");
    expect(resultado.datos.alertas[0].explicacion).toBe(
      "Este tipo de alerta se confirmó 7 de 9 veces en esta Mesa.",
    );

    const guarda = evaluarGuardaSalida({
      rol: "auditor",
      urlBase,
      texto: `Prioridad principal: Suministros del Cauca SAS (puntaje 103,5, monto $15.000.000 COP). Este tipo de alerta se confirmó 7 de 9 veces en esta Mesa. Detalle en ${resultado.enlaceMesa}`,
      resultadosHerramientas: [resultado],
    });
    expect(guarda.violaciones).toEqual([]);
    expect(guarda.ok).toBe(true);
  });

  test("instructions.md indica usar priorizar_alertas cuando preguntan qué revisar primero", () => {
    const instrucciones = readFileSync(
      join(import.meta.dir, "..", "agent", "instructions.md"),
      "utf8",
    );
    expect(instrucciones).toContain("priorizar_alertas");
  });
});
