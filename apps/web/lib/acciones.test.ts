import { describe, expect, test } from "bun:test";
import {
  ACCIONES,
  type DefinicionAccion,
  definirAccion,
  ROLES,
} from "@control-vivo/ontology";
import { z } from "zod";
import { accionesParaRol, agruparPorPieza, vistaDeAccion } from "./acciones";

const solo = (id: string, roles: DefinicionAccion["roles"], pieza: 1 | 4) =>
  definirAccion({
    id,
    titulo: id,
    descripcion: id,
    pieza,
    roles,
    entrada: z.object({ montoCop: z.string() }),
  });

const registro = [
  solo("asignacion.crear", ["ordenador"], 4),
  solo("actor.registrar", ["coordinador"], 1),
  solo("tope.ajustar", ["coordinador", "ordenador"], 4),
];

describe("acciones por rol", () => {
  test("cada rol ve solo las acciones que puede ejecutar", () => {
    expect(accionesParaRol(registro, "ordenador").map((a) => a.id)).toEqual([
      "asignacion.crear",
      "tope.ajustar",
    ]);
    expect(accionesParaRol(registro, "auditor")).toEqual([]);
  });

  test("se agrupan por pieza en el orden del reto, sin grupos vacíos", () => {
    const grupos = agruparPorPieza(accionesParaRol(registro, "coordinador"));
    expect(grupos.map((g) => [g.pieza, g.acciones.map((a) => a.id)])).toEqual([
      [1, ["actor.registrar"]],
      [4, ["tope.ajustar"]],
    ]);
    expect(grupos[0].titulo).toBe("Actores registrados");
  });

  test("el auditor solo consulta y los demás roles conservan sistema.ping", () => {
    expect(accionesParaRol(ACCIONES, "auditor")).toEqual([]);
    for (const rol of ROLES) {
      if (rol === "auditor") continue;
      expect(accionesParaRol(ACCIONES, rol).map((a) => a.id)).toContain(
        "sistema.ping",
      );
    }
  });

  test("toda acción del registro se puede dibujar", () => {
    for (const accion of ACCIONES) {
      expect(vistaDeAccion(accion).id).toBe(accion.id);
    }
    expect(vistaDeAccion(registro[0]).campos[0].tipo).toBe("monto");
  });
});

describe("acciones de presupuesto del registro", () => {
  test("las siete acciones de presupuesto aparecen para algún rol", () => {
    const visibles = new Set(
      ROLES.flatMap((rol) => accionesParaRol(ACCIONES, rol).map((a) => a.id)),
    );
    for (const id of [
      "rubro.crear",
      "topes.definir",
      "topes.reasignar",
      "presupuesto.comprometer",
      "presupuesto.retirar",
      "asignacion.crear",
      "asignacion.aprobar",
    ]) {
      expect(visibles.has(id)).toBe(true);
    }
  });

  test("topes.reasignar ofrece los dos rubros como selectores", () => {
    const accion = ACCIONES.find((a) => a.id === "topes.reasignar");
    expect(accion).toBeDefined();
    if (!accion) {
      return;
    }
    const campos = Object.fromEntries(
      vistaDeAccion(accion).campos.map((c) => [c.nombre, c]),
    );
    expect(campos.desdeRubroId?.fuente).toBe("rubros");
    expect(campos.haciaRubroId?.fuente).toBe("rubros");
  });
});
