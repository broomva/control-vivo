import { afterEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { GET as ronda } from "../../agente/ronda/route";
import { usarResolvedorSesionEnPruebas } from "../../lecturas/compartido";
import { GET, POST } from "./route";

afterEach(() => usarResolvedorSesionEnPruebas());

test("solo el token del servicio accede a la verificación, su caché y la selección de ronda", async () => {
  for (const procedencia of ["demo", "navegador"] as const) {
    usarResolvedorSesionEnPruebas(async () => ({
      procedencia,
      workspaceId: randomUUID(),
      nombre: "Prueba",
      usuario: { id: "prueba", rol: "coordinador" },
    }));
    for (const ruta of [GET, POST, ronda]) {
      const r = await ruta(new Request("https://example.org"));
      expect(r.status).toBe(401);
      expect(r.headers.get("cache-control")).toBe("no-store");
    }
  }
});

test("el servicio no admite documentos en lugar del id ni como campo adicional", async () => {
  usarResolvedorSesionEnPruebas(async () => ({
    procedencia: "token",
    workspaceId: randomUUID(),
    nombre: "Prueba",
    usuario: { id: "agente", rol: "service_agent" },
  }));
  expect(
    (await GET(new Request("https://example.org?proveedorId=12345"))).status,
  ).toBe(400);
  const payload = { proveedorId: randomUUID(), fuente: "rues", nit: "12345" };
  const r = await POST(
    new Request("https://example.org", {
      method: "POST",
      body: JSON.stringify({
        payload,
        mode: "commit",
        idempotencyKey: randomUUID(),
      }),
    }),
  );
  expect(r.status).toBe(400);
  expect(await r.text()).not.toContain(payload.nit);
});
