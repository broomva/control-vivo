import { expect, test } from "bun:test";
import { join } from "node:path";
import { leerPaqueteOcds } from "@control-vivo/kernel";
import { autoImplementMethods } from "next/dist/server/route-modules/app-route/helpers/auto-implement-methods";
import { NextRequest } from "next/server";
import { WORKSPACE_DEMO } from "@/lib/sesion";
import { prepararBaseDePrueba } from "../../../../../../packages/kernel/src/pruebas";
import { correrEscenario } from "../../../../../../scripts/demo/escenario";
import * as ruta from "./route";

const url = "https://example.org/api/publico/ocds";

test("GET solo descarga la demostración, sin caché incluso cuando está vacía", async () => {
  const base = await prepararBaseDePrueba();
  try {
    const semilla = Bun.spawn(["bun", "packages/kernel/scripts/seed.ts"], {
      cwd: join(import.meta.dir, "../../../../../.."),
      env: { ...process.env, CONTROL_VIVO_SCHEMA: base.esquema },
      stdout: "ignore",
      stderr: "pipe",
    });
    if ((await semilla.exited) !== 0)
      throw new Error(await new Response(semilla.stderr).text());

    const vacia = await ruta.GET(new Request(url));
    expect(vacia.status).toBe(204);
    expect(vacia.headers.get("cache-control")).toBe("no-store");
    expect(await vacia.text()).toBe("");

    expect((await correrEscenario({ hoy: "2026-12-12" })).ok).toBe(true);
    const otro = await base.crearWorkspace();
    const respuesta = await ruta.GET(new Request(url));
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("cache-control")).toBe("no-store");
    expect(respuesta.headers.get("content-disposition")).toBe(
      'attachment; filename="control-vivo-demo-ocds.json"',
    );
    const cuerpo = await respuesta.text();
    expect(cuerpo).toBe(
      JSON.stringify(await leerPaqueteOcds(WORKSPACE_DEMO, url)),
    );
    const consulta = await ruta.GET(new Request(`${url}?workspace=${otro}`));
    expect(consulta.status).toBe(200);
    expect(await consulta.text()).toBe(cuerpo);
  } finally {
    await base.cerrar();
  }
});

test("Next.js devuelve 405 para POST en la ruta de descarga", async () => {
  const { POST } = autoImplementMethods(ruta);
  const respuesta = await POST(new NextRequest(url, { method: "POST" }), {});
  expect(respuesta).toMatchObject({ status: 405 });
});
