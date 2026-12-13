import { expect, test } from "bun:test";
import { resolve } from "node:path";
import {
  leerTablero,
  listarPagos,
  listarRecibidos,
} from "@control-vivo/kernel";
import { GrafoActores } from "@/components/grafo";
import { leerDetalle } from "@/lib/atlas/datos";
import { WORKSPACE_DEMO } from "@/lib/sesion";
import { prepararBaseDePrueba } from "../../../../packages/kernel/src/pruebas";
import { correrEscenario } from "../../../../scripts/demo/escenario";
import { casosMesa } from "./mesa";
import { red } from "./modelo";

test("agrupa las lecturas por asignación y excluye el espacio de pruebas del componente", async () => {
  const base = await prepararBaseDePrueba();
  try {
    const semilla = Bun.spawn(
      ["bun", "--no-env-file", "packages/kernel/scripts/seed.ts"],
      {
        cwd: resolve(import.meta.dir, "../../../.."),
        env: { ...process.env, CONTROL_VIVO_SCHEMA: base.esquema },
        stdout: "ignore",
        stderr: "ignore",
      },
    );
    expect(await semilla.exited).toBe(0);
    expect((await correrEscenario({ hoy: "2026-12-12" })).ok).toBe(true);
    const id = WORKSPACE_DEMO;
    const lecturas = {
      tablero: await leerTablero(id),
      detalle: await leerDetalle(id),
      pagos: await listarPagos(id),
      recibidos: await listarRecibidos(id),
    };
    const casos = casosMesa(lecturas);
    expect(casos.length).toBeGreaterThan(0);
    expect(lecturas.pagos.length).toBeGreaterThan(0);
    expect(lecturas.recibidos.length).toBeGreaterThan(0);
    for (const c of casos) {
      const { enlaces } = red(c);
      const pago = lecturas.pagos
        .filter((p) => p.asignacionId === c.id)
        .reduce((s, p) => s + BigInt(p.montoCop), 0n);
      expect(enlaces.find((e) => e.accion === "paga")?.valor).toBe(
        String(pago),
      );
      expect(enlaces.some((e) => e.accion === "recibe")).toBe(
        lecturas.recibidos.some((r) => r.asignacionId === c.id),
      );
      expect(JSON.stringify(c)).not.toMatch(
        /"(nit|numero|receptor|evidencia|codigo|rubroId|facturaId)":/,
      );
    }
    const vista = await GrafoActores({ workspaceId: id, lecturas });
    expect(vista.props.mesa).toEqual([]);
    expect(vista.props.inicial.origen).toMatch(/^SECOP/);
    const otro = await GrafoActores({
      workspaceId: await base.crearWorkspace(),
      lecturas,
    });
    expect(otro.props.mesa).toEqual([]);
  } finally {
    await base.cerrar();
  }
}, 60000);
