import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { herramientaPermitidaParaAlcance } from "../agent/lib/permisos-sesion";
import { verificarProveedor } from "../agent/lib/verificaciones";

test("solo funcionario o ronda recibe las herramientas de verificación", () => {
  for (const h of ["leer_verificaciones", "verificar_proveedor"] as const) {
    expect(herramientaPermitidaParaAlcance(h, "whatsapp_publico", true)).toBe(
      false,
    );
    expect(herramientaPermitidaParaAlcance(h, "denegado")).toBe(false);
    expect(herramientaPermitidaParaAlcance(h, "interno")).toBe(false);
    expect(herramientaPermitidaParaAlcance(h, "whatsapp_funcionario")).toBe(
      true,
    );
    expect(herramientaPermitidaParaAlcance(h, "interno", true)).toBe(true);
  }
});

test("el cliente envía id y fuente por la ruta del servicio", async () => {
  const payload = { proveedorId: randomUUID(), fuente: "rues" as const };
  const llamadas: unknown[] = [];
  await verificarProveedor(payload, {
    env: { CONTROL_VIVO_AGENTE_TOKEN: randomUUID() },
    fetchImpl: (async (url, init) => {
      llamadas.push([String(url), JSON.parse(String(init?.body)).payload]);
      return Response.json({ ok: true });
    }) as typeof fetch,
  });
  expect(llamadas).toEqual([
    ["http://127.0.0.1:3000/api/actions/agente.verificar", payload],
  ]);
});
