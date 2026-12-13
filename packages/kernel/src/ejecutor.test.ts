import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { conLectura } from "./db";
import { ejecutar, type Usuario } from "./ejecutor";
import { verificarEspina } from "./espina";
import "./handlers";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "./pruebas";
import { leerTablero } from "./tablero";

let base: BaseDePrueba;
let workspaceId: string;
const coordinador: Usuario = { id: "usuario-coordinador", rol: "coordinador" };

beforeAll(async () => {
  base = await prepararBaseDePrueba();
  workspaceId = await base.crearWorkspace();
});

afterAll(async () => {
  await base.cerrar();
});

async function contarEventos(): Promise<number> {
  return conLectura(async (tx) => {
    const fila = await tx.query<{ total: string }>(
      "select count(*)::text as total from spine_events where workspace_id = $1",
      [workspaceId],
    );
    return Number(fila.rows[0].total);
  });
}

describe("ejecutor", () => {
  test("el auditor no puede confirmar sistema.ping ni dejar una nota en la espina", async () => {
    const antes = await contarEventos();
    const resultado = await ejecutar({
      workspaceId,
      actionId: "sistema.ping",
      payload: { nota: "prueba de permisos" },
      mode: "commit",
      idempotencyKey: llaveDePrueba("ping-auditor"),
      usuario: { id: "usuario-auditor", rol: "auditor" },
    });
    expect(resultado.error?.codigo).toBe("ROL_NO_AUTORIZADO");
    expect(resultado.eventoId).toBeNull();
    expect(await contarEventos()).toBe(antes);
  });

  test("simulate corre la acción y no deja rastro", async () => {
    const antes = await contarEventos();
    const resultado = await ejecutar({
      workspaceId,
      actionId: "sistema.ping",
      payload: { nota: "simulación" },
      mode: "simulate",
      idempotencyKey: llaveDePrueba("simulate-1"),
      usuario: coordinador,
    });
    expect(resultado.ok).toBe(true);
    expect(resultado.eventoId).toBeNull();
    expect(await contarEventos()).toBe(antes);
  });

  test("commit deja un evento y la misma idempotencyKey no lo repite", async () => {
    const antes = await contarEventos();
    const solicitud = {
      workspaceId,
      actionId: "sistema.ping",
      payload: { nota: "primera" },
      mode: "commit" as const,
      idempotencyKey: llaveDePrueba("commit-1"),
      usuario: coordinador,
    };
    const primero = await ejecutar(solicitud);
    const segundo = await ejecutar(solicitud);
    expect(primero.ok).toBe(true);
    expect(primero.eventoId).not.toBeNull();
    expect(primero.repetido).toBe(false);
    expect(segundo.repetido).toBe(true);
    expect(segundo.eventoId).toBe(primero.eventoId);
    expect(await contarEventos()).toBe(antes + 1);
  });

  test("rechaza una acción desconocida, una entrada inválida y un workspace inexistente", async () => {
    const comun = {
      workspaceId,
      mode: "commit" as const,
      usuario: coordinador,
    };
    const desconocida = await ejecutar({
      ...comun,
      actionId: "no.existe",
      payload: {},
      idempotencyKey: llaveDePrueba("rechazo-1"),
    });
    expect(desconocida.error?.codigo).toBe("ACCION_DESCONOCIDA");
    const invalida = await ejecutar({
      ...comun,
      actionId: "sistema.ping",
      payload: { nota: "" },
      idempotencyKey: llaveDePrueba("rechazo-2"),
    });
    expect(invalida.error?.codigo).toBe("ENTRADA_INVALIDA");
    const sinWorkspace = await ejecutar({
      ...comun,
      workspaceId: "00000000-0000-4000-8000-000000000000",
      actionId: "sistema.ping",
      payload: { nota: "hola" },
      idempotencyKey: llaveDePrueba("rechazo-3"),
    });
    expect(sinWorkspace.error?.codigo).toBe("WORKSPACE_DESCONOCIDO");
  });

  test("dos commits simultáneos quedan encadenados y la espina sigue íntegra", async () => {
    await Promise.all(
      ["a", "b", "c", "d"].map((sufijo) =>
        ejecutar({
          workspaceId,
          actionId: "sistema.ping",
          payload: { nota: `concurrente ${sufijo}` },
          mode: "commit",
          idempotencyKey: llaveDePrueba(`concurrente-${sufijo}`),
          usuario: coordinador,
        }),
      ),
    );
    const verificacion = await conLectura((tx) =>
      verificarEspina(tx, workspaceId),
    );
    expect(verificacion.integra).toBe(true);
    expect(verificacion.eventos).toBeGreaterThanOrEqual(5);
  });

  test("una fila alterada rompe la verificación de la espina", async () => {
    const otro = await base.crearWorkspace("Otro espacio");
    for (const nota of ["uno", "dos", "tres"]) {
      await ejecutar({
        workspaceId: otro,
        actionId: "sistema.ping",
        payload: { nota },
        mode: "commit",
        idempotencyKey: llaveDePrueba(`alterada-${nota}`),
        usuario: coordinador,
      });
    }
    const alterada = await conLectura(async (tx) => {
      await tx.query(
        `update spine_events set payload = '{"nota":"cambiada"}'::jsonb
          where workspace_id = $1 and seq = (
            select min(seq) from spine_events where workspace_id = $1)`,
        [otro],
      );
      return verificarEspina(tx, otro);
    });
    expect(alterada.integra).toBe(false);
  });
});

describe("tablero", () => {
  test("un workspace nuevo se lee con total en cero y sin rubros", async () => {
    const tablero = await leerTablero(workspaceId);
    expect(tablero?.totalComprometidoCop).toBe("0");
    expect(tablero?.rubros).toEqual([]);
    expect(
      await leerTablero("00000000-0000-4000-8000-000000000000"),
    ).toBeUndefined();
  });
});
