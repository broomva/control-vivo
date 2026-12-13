/**
 * `ultimoEvento` es el `seq` más alto en orden numérico, no el mayor como
 * texto ("9" > "46" y "99" > "105" como texto). Esquema propio: `seq` es
 * global en el esquema y aquí empieza en 1, así el conteo cruza 9 y 99.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { conLectura, ejecutar } from "../index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../pruebas";
import { flujoDelFondo } from "./flujo";

let base: BaseDePrueba;
const espera = 120_000;
beforeAll(async () => {
  base = await prepararBaseDePrueba();
}, espera);
afterAll(async () => {
  await base.cerrar();
}, espera);

async function ping(workspaceId: string, veces: number) {
  for (let i = 0; i < veces; i += 1) {
    const r = await ejecutar({
      workspaceId,
      actionId: "sistema.ping",
      payload: { nota: `evento ${i}` },
      usuario: { rol: "coordinador", id: "coordinador" },
      mode: "commit",
      idempotencyKey: llaveDePrueba(crypto.randomUUID()),
    });
    expect(r.decision).toBe("permitido");
  }
}

async function ultimoSeq(workspaceId: string) {
  return conLectura(async (tx) => {
    const {
      rows: [fila],
    } = await tx.query<{ ultimo: string }>(
      "select max(seq)::text as ultimo from spine_events where workspace_id = $1",
      [workspaceId],
    );
    return fila.ultimo;
  });
}

test(
  "ultimoEvento sigue avanzando después del evento 9 y del 99",
  async () => {
    const ws = await base.crearWorkspace("Fondo con muchos eventos");
    await ping(ws, 46);
    const a46 = await flujoDelFondo(ws);
    expect(await ultimoSeq(ws)).toBe("46");
    expect(a46?.ultimoEvento).toBe("46");

    await ping(ws, 59);
    const a105 = await flujoDelFondo(ws);
    expect(await ultimoSeq(ws)).toBe("105");
    expect(a105?.ultimoEvento).toBe("105");
  },
  espera,
);
