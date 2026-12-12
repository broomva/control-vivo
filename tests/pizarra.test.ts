import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * La pizarra es un solo archivo estático. Su único punto de entrada de datos
 * ajenos (archivo importado o almacenamiento del navegador) es `parsearEstado`.
 * Esta prueba extrae ese bloque del HTML tal como se publica y lo ejercita:
 * no hay copia de la regla en la prueba.
 */
const html = readFileSync(
  join(import.meta.dir, "..", "public", "pizarra.html"),
  "utf8",
);
const bloque = html.match(
  /\/\* parsearEstado:inicio[^\n]*\n([\s\S]*?)\/\* parsearEstado:fin \*\//,
);
if (!bloque) {
  throw new Error("public/pizarra.html ya no tiene el bloque parsearEstado");
}

type Estado = { nodos: unknown[]; marcos: unknown[]; flechas: unknown[] };
type Tope = Record<
  "bytes" | "nodos" | "marcos" | "flechas" | "texto" | "id",
  number
>;
const { parsearEstado, TOPE } = new Function(
  `"use strict";\n${bloque[1]}\nreturn { parsearEstado, TOPE };`,
)() as {
  parsearEstado: (d: unknown, tipos: readonly string[]) => Estado | null;
  TOPE: Tope;
};

const TIPOS = ["idea", "paso", "carril"];
const nota = (extra: Record<string, unknown> = {}) => ({
  id: "n1",
  t: "idea",
  titulo: "Título",
  txt: "Texto",
  x: 10,
  y: 20,
  w: 220,
  ...extra,
});
const marco = (extra: Record<string, unknown> = {}) => ({
  id: "z0",
  titulo: "Zona",
  x: 0,
  y: 0,
  w: 800,
  h: 600,
  ...extra,
});
const tablero = (extra: Record<string, unknown> = {}) => ({
  nodos: [nota(), nota({ id: "n2" })],
  marcos: [marco()],
  flechas: [{ de: "n1", a: "n2", etiqueta: "paga" }],
  ...extra,
});
const leer = (d: unknown) => parsearEstado(d, TIPOS);

describe("pizarra: parsearEstado", () => {
  test("un tablero bien formado sale igual y sin campos de más", () => {
    const entrada = tablero({
      nodos: [nota({ onclick: "x", style: "y" }), nota({ id: "n2" })],
    });
    expect(leer(entrada)).toEqual({
      nodos: [nota(), nota({ id: "n2" })],
      marcos: [marco()],
      flechas: [{ de: "n1", a: "n2", etiqueta: "paga" }],
    });
  });

  test("una posición o un tamaño que no es un número finito se rechaza", () => {
    const inyeccion =
      "0;position:fixed;inset:0;background:url(https://example.invalid/p)";
    for (const campo of ["x", "y", "w"]) {
      for (const valor of [inyeccion, "10", null, Number.NaN, 1e12, {}]) {
        expect(leer(tablero({ nodos: [nota({ [campo]: valor })] }))).toBeNull();
      }
    }
    for (const campo of ["x", "y", "w", "h"]) {
      for (const valor of [inyeccion, undefined, Number.POSITIVE_INFINITY]) {
        expect(
          leer(tablero({ marcos: [marco({ [campo]: valor })] })),
        ).toBeNull();
      }
    }
  });

  test("un tipo fuera de la lista se rechaza (no llega a la clase CSS)", () => {
    for (const t of ["idea x", "constructor", "", 3, undefined]) {
      expect(leer(tablero({ nodos: [nota({ t })] }))).toBeNull();
    }
  });

  test("elementos que no son objetos, ids repetidos o textos que no son texto se rechazan", () => {
    expect(leer(tablero({ nodos: [null] }))).toBeNull();
    expect(leer(tablero({ marcos: [{}] }))).toBeNull();
    expect(leer(tablero({ flechas: [null] }))).toBeNull();
    expect(leer(tablero({ nodos: [nota(), nota()] }))).toBeNull();
    expect(leer(tablero({ marcos: [marco({ id: "n1" })] }))).toBeNull();
    expect(leer(tablero({ nodos: [nota({ titulo: {} })] }))).toBeNull();
    expect(leer(tablero({ marcos: [marco({ titulo: 7 })] }))).toBeNull();
    expect(
      leer(tablero({ flechas: [{ de: "n1", a: "n2", etiqueta: [] }] })),
    ).toBeNull();
    for (const raiz of [null, [], "x", 3, {}, { nodos: [], marcos: [] }]) {
      expect(leer(raiz)).toBeNull();
    }
  });

  test("los topes de cantidad y de largo se aplican", () => {
    const muchas = (n: number) =>
      Array.from({ length: n }, (_, i) => nota({ id: `n${i}` }));
    expect(
      leer(tablero({ nodos: muchas(TOPE.nodos), flechas: [] })),
    ).not.toBeNull();
    expect(
      leer(tablero({ nodos: muchas(TOPE.nodos + 1), flechas: [] })),
    ).toBeNull();
    expect(
      leer(
        tablero({
          flechas: Array(TOPE.flechas + 1).fill({ de: "n1", a: "n2" }),
        }),
      ),
    ).toBeNull();
    expect(
      leer(
        tablero({
          marcos: Array.from({ length: TOPE.marcos + 1 }, (_, i) =>
            marco({ id: `z${i}` }),
          ),
        }),
      ),
    ).toBeNull();
    expect(
      leer(tablero({ nodos: [nota({ txt: "a".repeat(TOPE.texto + 1) })] })),
    ).toBeNull();
    expect(
      leer(tablero({ nodos: [nota({ id: "a".repeat(TOPE.id + 1) })] })),
    ).toBeNull();
  });

  test("una flecha hacia una nota que no existe se descarta sin romper el tablero", () => {
    const limpio = leer(
      tablero({
        flechas: [
          { de: "n1", a: "no-existe" },
          { de: "n1", a: "n1" },
          { de: "z0", a: "n2" },
          { de: "n2", a: "n1" },
        ],
      }),
    );
    expect(limpio?.flechas).toEqual([{ de: "n2", a: "n1" }]);
  });
});

describe("pizarra: el archivo publicado", () => {
  test("no escribe estilos ni HTML a partir de datos", () => {
    expect(html).not.toContain("cssText");
    expect(html.match(/innerHTML\s*=\s*[^;]+/g)).toEqual([
      'innerHTML = "<i></i>"',
    ]);
    expect(html).not.toMatch(/insertAdjacentHTML|document\.write|outerHTML/);
  });

  test("todo lo que se importa o se carga pasa por parsearEstado", () => {
    const usos = html.match(/parsearEstado\(/g) ?? [];
    // definición + cargar() + importar
    expect(usos.length).toBe(3);
    expect(html).toContain("f.size > TOPE.bytes");
    expect(html).not.toMatch(/estado\s*=\s*\{\s*nodos:\s*d\./);
  });

  test("no pide nada a otros servidores", () => {
    const urls = html.match(/https?:\/\/[^\s"'`)<]+/g) ?? [];
    expect(urls).toEqual(["http://www.w3.org/2000/svg"]);
  });
});
