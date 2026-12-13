import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * La pizarra es un solo archivo estático y no recibe datos de nadie: no
 * importa archivos ni pide nada a la red. Lo único que lee es lo que ella
 * misma guardó en el navegador, y lo lee con `leerGuardado`. Esta prueba
 * extrae ese bloque del HTML tal como se publica y lo ejercita: no hay copia
 * de la regla en la prueba.
 */
const html = readFileSync(
  join(import.meta.dir, "..", "public", "pizarra.html"),
  "utf8",
);
test("la pizarra pública pide no indexar y omite la estrategia del equipo", () => {
  expect(html).toContain('<meta name="robots" content="noindex">');
  expect(html).not.toMatch(/jurado|pitch|lo que más pesa|quién graba|en main/i);
});

const bloque = html.match(
  /\/\* leerGuardado:inicio[^\n]*\n([\s\S]*?)\/\* leerGuardado:fin \*\//,
);
if (!bloque) {
  throw new Error("public/pizarra.html ya no tiene el bloque leerGuardado");
}

type Estado = { nodos: unknown[]; marcos: unknown[]; flechas: unknown[] };
type Guardado = { rev: number; estado: Estado };
const { leerGuardado, etiquetaZona } = new Function(
  `"use strict";\n${bloque[1]}\nreturn { leerGuardado, etiquetaZona };`,
)() as {
  leerGuardado: (
    texto: string | null,
    tipos: readonly string[],
  ) => Guardado | null;
  etiquetaZona: (titulo: string) => string;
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
  v: 1,
  rev: 2,
  nodos: [nota(), nota({ id: "n2" })],
  marcos: [marco()],
  flechas: [{ de: "n1", a: "n2", etiqueta: "paga" }],
  ...extra,
});
const leer = (d: unknown) => leerGuardado(JSON.stringify(d), TIPOS);

describe("pizarra: leerGuardado", () => {
  test("un tablero guardado sale igual, con su revisión y sin campos de más", () => {
    const entrada = tablero({
      nodos: [nota({ onclick: "x", style: "y" }), nota({ id: "n2" })],
    });
    expect(leer(entrada)).toEqual({
      rev: 2,
      estado: {
        nodos: [nota(), nota({ id: "n2" })],
        marcos: [marco()],
        flechas: [{ de: "n1", a: "n2", etiqueta: "paga" }],
      },
    });
    expect(leer(tablero({ rev: "9" }))?.rev).toBe(1);
  });

  test("no hay topes: una nota muy larga o un tablero muy grande se vuelven a leer", () => {
    const largo = "a".repeat(50_000);
    expect(
      leer(tablero({ nodos: [nota({ txt: largo, titulo: largo })] }))?.estado
        .nodos,
    ).toEqual([nota({ txt: largo, titulo: largo })]);
    const muchas = Array.from({ length: 5000 }, (_, i) =>
      nota({ id: `n${i}`, x: i * 1e6 }),
    );
    expect(
      leer(tablero({ nodos: muchas, flechas: [] }))?.estado.nodos,
    ).toHaveLength(5000);
  });

  test("sin nada guardado, o con algo que no es un tablero, no devuelve nada", () => {
    expect(leerGuardado(null, TIPOS)).toBeNull();
    for (const texto of ["", "hola", "{", "null", "[]", "3", '"x"', "{}"]) {
      expect(leerGuardado(texto, TIPOS)).toBeNull();
    }
    expect(leer({ nodos: [], marcos: [] })).toBeNull();
  });

  test("una posición o un tamaño que no es un número finito se rechaza", () => {
    const inyeccion =
      "0;position:fixed;inset:0;background:url(https://example.invalid/p)";
    for (const campo of ["x", "y", "w"]) {
      for (const valor of [inyeccion, "10", null, {}]) {
        expect(leer(tablero({ nodos: [nota({ [campo]: valor })] }))).toBeNull();
      }
    }
    for (const campo of ["x", "y", "w", "h"]) {
      for (const valor of [inyeccion, null, "800"]) {
        expect(
          leer(tablero({ marcos: [marco({ [campo]: valor })] })),
        ).toBeNull();
      }
    }
    for (const w of [0, -5]) {
      expect(leer(tablero({ nodos: [nota({ w })] }))).toBeNull();
      expect(leer(tablero({ marcos: [marco({ h: w })] }))).toBeNull();
    }
  });

  test("un tipo fuera de la lista se rechaza (no llega a la clase CSS)", () => {
    for (const t of ["idea x", "constructor", "__proto__", "", 3, null]) {
      expect(leer(tablero({ nodos: [nota({ t })] }))).toBeNull();
    }
  });

  test("elementos que no son objetos, ids repetidos o textos que no son texto se rechazan", () => {
    expect(leer(tablero({ nodos: [null] }))).toBeNull();
    expect(leer(tablero({ marcos: [{}] }))).toBeNull();
    expect(leer(tablero({ flechas: [null] }))).toBeNull();
    expect(leer(tablero({ nodos: [nota(), nota()] }))).toBeNull();
    expect(leer(tablero({ marcos: [marco({ id: "n1" })] }))).toBeNull();
    expect(leer(tablero({ nodos: [nota({ id: "" })] }))).toBeNull();
    expect(leer(tablero({ nodos: [nota({ titulo: {} })] }))).toBeNull();
    expect(leer(tablero({ nodos: [nota({ txt: {} })] }))).toBeNull();
    expect(leer(tablero({ marcos: [marco({ titulo: 7 })] }))).toBeNull();
    expect(
      leer(tablero({ flechas: [{ de: "n1", a: "n2", etiqueta: [] }] })),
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
    expect(limpio?.estado.flechas).toEqual([{ de: "n2", a: "n1" }]);
  });
});

describe("pizarra: etiquetaZona", () => {
  test("los títulos del borrador conservan su forma corta", () => {
    expect(etiquetaZona("1 · El reto: qué pide el PNUD")).toBe("1 · El reto");
    expect(etiquetaZona("2 · Actores, y quién hace qué")).toBe("2 · Actores");
    expect(etiquetaZona("Ideas")).toBe("Ideas");
  });

  test("un título enorme, con o sin separadores, da una etiqueta corta de una línea", () => {
    for (const titulo of [
      "Zona ".repeat(1000),
      "x".repeat(5000),
      `1 · ${"larguísimo ".repeat(500)}`,
      "a\nb\n".repeat(400),
      " · ".repeat(300),
    ]) {
      const etiqueta = etiquetaZona(titulo);
      expect(etiqueta.length).toBeLessThanOrEqual(48);
      expect(etiqueta).not.toMatch(/\n/);
    }
  });
});

describe("pizarra: el archivo publicado", () => {
  test("la barra usa la etiqueta corta y limita el ancho de sus botones", () => {
    expect(html).toContain("b.textContent = etiquetaZona(m.titulo);");
    expect(html).toMatch(
      /#barra \.bt \{ max-width: \d+px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; \}/,
    );
  });

  test("no recibe archivos ni datos de fuera", () => {
    expect(html).not.toMatch(/type="file"|FileReader|\.files\b|\.text\(\)/);
    expect(html).not.toMatch(
      /fetch\(|XMLHttpRequest|WebSocket|EventSource|postMessage|location\.(hash|search)|URLSearchParams/,
    );
    const urls = html.match(/https?:\/\/[^\s"'`)<]+/g) ?? [];
    expect(urls).toEqual(["http://www.w3.org/2000/svg"]);
  });

  test("lo guardado solo entra por leerGuardado", () => {
    // Una sola lectura del almacenamiento, y su texto va directo a leerGuardado.
    expect(html.match(/localStorage\.getItem\(/g)).toHaveLength(1);
    expect(html.match(/JSON\.parse\(/g)).toHaveLength(1);
    expect(html).toMatch(
      /const g = leerGuardado\(texto, TIPOS_VALIDOS\);\s*if \(!g\) return null;\s*revision = g\.rev; return g\.estado;/,
    );
  });

  test("no escribe estilos ni HTML a partir de datos", () => {
    expect(html).not.toContain("cssText");
    expect(html.match(/innerHTML\s*=\s*[^;]+/g)).toEqual([
      'innerHTML = "<i></i>"',
    ]);
    expect(html).not.toMatch(/insertAdjacentHTML|document\.write|outerHTML/);
  });
});
