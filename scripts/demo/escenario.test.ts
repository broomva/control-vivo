import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { conLectura, ejecutar, leerTablero } from "@control-vivo/kernel";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../packages/kernel/src/pruebas";
import { type Corrida, correrEscenario, WORKSPACE_DEMO } from "./escenario";

const RAIZ = join(import.meta.dir, "..", "..");

/** Corre la semilla real (`bun run db:seed`) sobre el esquema de prueba. */
async function sembrar(esquema: string) {
  const proceso = Bun.spawn(["bun", "packages/kernel/scripts/seed.ts"], {
    cwd: RAIZ,
    env: { ...process.env, CONTROL_VIVO_SCHEMA: esquema },
    stdout: "pipe",
    stderr: "pipe",
  });
  if ((await proceso.exited) !== 0) {
    throw new Error(await new Response(proceso.stderr).text());
  }
}

/** Todo lo que el escenario puede cambiar, menos la hora de lectura. */
async function estado() {
  const tablero = await leerTablero(WORKSPACE_DEMO);
  const conteos = await conLectura(async (tx) => {
    const tablas = [
      "actores",
      "compromisos_presupuesto",
      "proveedores",
      "asignaciones",
      "facturas",
      "recibidos",
      "pagos",
      "cambios_tope",
      "spine_events",
      "alertas",
      "idempotency_keys",
    ];
    const salida: Record<string, string> = {};
    for (const tabla of tablas) {
      const fila = await tx.query<{ n: string }>(
        `select count(*)::text as n from ${tabla} where workspace_id = $1`,
        [WORKSPACE_DEMO],
      );
      salida[tabla] = fila.rows[0].n;
    }
    return salida;
  });
  return { tablero: { ...tablero, actualizadoEn: "" }, conteos };
}

const BLOQUEOS_ESPERADOS: Record<string, string> = {
  "prov-restringido": "PROVEEDOR_LISTA_RESTRICTIVA",
  "asig-kits-extra": "CUPO_EXCEDIDO",
  "asig-kits-congelado": "RUBRO_CONGELADO",
  "fac-agua-repetida": "FACTURA_DUPLICADA",
  "fac-agua-mismo-cufe": "FACTURA_DUPLICADA",
  "fac-agua-otro-emisor": "EMISOR_NO_COINCIDE",
  "fac-kits-inflada": "FACTURADO_SUPERA_ASIGNADO",
  "pago-kits": "SIN_RECIBIDO",
  "pago-botiquines-retenido": "FACTURA_NO_LIBERADA",
};

describe("escenario de demostración", () => {
  let base: BaseDePrueba;
  let primera: Corrida;
  let segunda: Corrida;
  let despuesDePrimera: Awaited<ReturnType<typeof estado>>;
  let despuesDeSegunda: Awaited<ReturnType<typeof estado>>;

  beforeAll(async () => {
    base = await prepararBaseDePrueba();
    await sembrar(base.esquema);
    primera = await correrEscenario();
    despuesDePrimera = await estado();
    segunda = await correrEscenario();
    despuesDeSegunda = await estado();
  });

  afterAll(async () => {
    await base.cerrar();
  });

  test("cada paso sale como se cuenta: ninguno inesperado ni omitido", () => {
    expect(primera.inesperados).toEqual([]);
    expect(primera.pasos.some((p) => p.decision === "omitido")).toBe(false);
    expect(primera.pasos.some((p) => p.repetido)).toBe(false);
  });

  test("los pasos bloqueados son los esperados, con su código", () => {
    const bloqueados = Object.fromEntries(
      primera.pasos
        .filter((p) => p.decision === "bloqueado")
        .map((p) => [p.id, p.codigos]),
    );
    expect(Object.keys(bloqueados).sort()).toEqual(
      Object.keys(BLOQUEOS_ESPERADOS).sort(),
    );
    for (const [id, codigo] of Object.entries(BLOQUEOS_ESPERADOS)) {
      expect([id, bloqueados[id]]).toEqual([id, [codigo]]);
    }
  });

  test("la segunda corrida no cambia nada: todo repetido, mismo estado final", () => {
    expect(segunda.inesperados).toEqual([]);
    expect(segunda.pasos.every((p) => p.repetido)).toBe(true);
    expect(segunda.pasos.map((p) => [p.id, p.decision, p.codigos])).toEqual(
      primera.pasos.map((p) => [p.id, p.decision, p.codigos]),
    );
    expect(despuesDeSegunda).toEqual(despuesDePrimera);
  });

  test("el tablero muestra comprometido, contratado y pagado, y un rubro en su tope", () => {
    const { tablero } = despuesDeSegunda;
    const suma = (campo: "contratadaCop" | "pagadaCop") =>
      (tablero.rubros ?? []).reduce((t, r) => t + BigInt(r[campo]), 0n);
    expect(BigInt(tablero.totalComprometidoCop ?? "0")).toBeGreaterThan(0n);
    expect(suma("contratadaCop")).toBeGreaterThan(0n);
    expect(suma("pagadaCop")).toBeGreaterThan(0n);
    const enSuTope = (tablero.rubros ?? []).filter(
      (r) => r.disponibleCop === "0" && !r.congelado && r.topeCop !== "0",
    );
    expect(enSuTope.map((r) => r.codigo)).toContain("EDUCACION");
  });

  test("se niega a correr sobre otro espacio", async () => {
    await expect(
      correrEscenario({ workspaceId: await base.crearWorkspace() }),
    ).rejects.toThrow("solo corre sobre el espacio de demostración");
  });
});

describe("escenario sobre un espacio de demostración ya usado", () => {
  test("se niega si hay movimientos que no son del escenario, sin tocar nada", async () => {
    const base = await prepararBaseDePrueba();
    try {
      await sembrar(base.esquema);
      const ajeno = await ejecutar({
        workspaceId: WORKSPACE_DEMO,
        actionId: "actor.registrar",
        payload: { nombre: "Actor ajeno (demo)", tipo: "ong", nit: "1-1" },
        mode: "commit",
        idempotencyKey: llaveDePrueba("actor-ajeno"),
        usuario: { id: "demo-coordinador", rol: "coordinador" },
      });
      expect(ajeno.decision).toBe("permitido");
      const antes = await estado();
      await expect(correrEscenario()).rejects.toThrow(
        "ya tiene movimientos que no son de este escenario",
      );
      expect(await estado()).toEqual(antes);
    } finally {
      await base.cerrar();
    }
  });
});
