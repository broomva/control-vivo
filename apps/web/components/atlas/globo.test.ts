import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { puntoMunicipio } from "@/lib/atlas/territorio";
import limites from "@/public/geo/colombia.json";
import { camara, contornos, distribuir, pais, posicion, tierra } from "./globo";

test("la máscara binaria y los contornos usan la misma esfera", () => {
  const bits = readFileSync(
    new URL("../../public/geo/tierra.bin", import.meta.url),
  );
  const puntos = tierra(bits);
  expect(puntos.length).toBeGreaterThan(0);
  const anillos = contornos(limites);
  expect(anillos.length).toBeGreaterThanOrEqual(Object.keys(limites).length);
  const mundo = camara(760, 560, 0);
  for (const p of [...puntos, ...anillos.flat()]) {
    const { x, y, z } = mundo.proyectar(p);
    expect(
      Math.hypot((x - mundo.cx) / mundo.radio, (y - mundo.cy) / mundo.radio, z),
    ).toBeCloseTo(1, 8);
  }
});

test("el recorrido conserva la sede de DIVIPOLA en el hemisferio visible y termina centrado", () => {
  const sede = puntoMunicipio("66001");
  if (!sede) throw new Error("Falta la cabecera de Pereira");
  for (const [ancho, alto] of [
    [358, 414],
    [768, 558],
  ]) {
    const cuadros = [0, 0.3, pais, 1].map((t) => camara(ancho, alto, t, sede));
    const radios = cuadros.map((c) => c.radio);
    expect(radios).toEqual([...radios].sort((a, b) => a - b));
    const posiciones = cuadros.map((c) => c.proyectar(posicion(sede)));
    expect(
      posiciones.every(
        (p) => p.z > 0 && p.x > 0 && p.x < ancho && p.y > 0 && p.y < alto,
      ),
    ).toBe(true);
    expect(posiciones[1].x).toBeGreaterThan(posiciones[0].x);
    expect(posiciones[3].x).toBeCloseTo(ancho / 2);
  }
});

test("las etiquetas densas respetan los márgenes y dan prioridad a la selección", () => {
  const foco = { x: 172, y: 186, r: 10, nombre: "Santiago de Cali" };
  const vecinas = [
    { x: 215, y: 121, r: 5, nombre: "Pereira" },
    { x: 226, y: 120, r: 4, nombre: "Manizales" },
  ];
  const etiquetas = distribuir(358, 414, foco, vecinas, { x: 176, y: 140 });
  expect(etiquetas[0].sitio).toBe(foco);
  expect(etiquetas.length).toBeGreaterThan(2);
  for (const [i, a] of etiquetas.entries()) {
    expect(a.x).toBeGreaterThanOrEqual(8);
    expect(a.x + a.ancho).toBeLessThanOrEqual(350);
    for (const b of etiquetas.slice(i + 1)) {
      expect(
        a.x + a.ancho <= b.x ||
          b.x + b.ancho <= a.x ||
          Math.abs(a.y - b.y) >= (a.alto + b.alto) / 2,
      ).toBe(true);
    }
  }
});
