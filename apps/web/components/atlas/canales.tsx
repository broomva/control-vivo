"use client";
import { useEffect, useRef } from "react";
import { coloresLienzo, observarTema, usePausa } from "./base";

export interface Canal {
  desde: string;
  hasta: string;
  peso: number;
  tipo?: "pago" | "bloqueo";
}
export function Canales({ canales }: { canales: Canal[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pausa = usePausa();
  const recorrido = useRef<number | null>(null);
  useEffect(() => {
    const lienzo = ref.current;
    const ctx = lienzo?.getContext("2d");
    const caja = lienzo?.parentElement;
    if (!lienzo || !ctx || !caja) return;
    let cuadro = 0;
    const nodos = new Map(
      [...caja.querySelectorAll<HTMLElement>("[data-nodo]")].map((n) => [
        n.dataset.nodo,
        n,
      ]),
    );
    function trazar(canvas: HTMLCanvasElement, c: CanvasRenderingContext2D) {
      if (!canvas.isConnected) return;
      const token = coloresLienzo(canvas);
      cancelAnimationFrame(cuadro);
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(devicePixelRatio, 2);
      canvas.width = r.width * dpr;
      canvas.height = r.height * dpr;
      c.scale(dpr, dpr);
      const rutas = canales.flatMap(({ desde, hasta, peso, tipo }) => {
        const a = nodos.get(desde)?.getBoundingClientRect();
        const b = nodos.get(hasta)?.getBoundingClientRect();
        if (!a || !b) return [];
        const vertical = b.top >= a.bottom && b.left < a.right;
        const x = (vertical ? a.left + a.width / 2 : a.right) - r.left;
        const y = (vertical ? a.bottom : a.top + a.height / 2) - r.top;
        const u = (vertical ? b.left + b.width / 2 : b.left) - r.left;
        const v = (vertical ? b.top : b.top + b.height / 2) - r.top;
        const mx = (x + u) / 2,
          my = (y + v) / 2;
        const puntos = [
          vertical ? x : mx,
          vertical ? my : y,
          vertical ? u : mx,
          vertical ? my : v,
        ] as const;
        const curva = new Path2D();
        curva.moveTo(x, y);
        curva.bezierCurveTo(...puntos, u, v);
        const color =
          tipo === "bloqueo"
            ? token("--bloqueo")
            : tipo === "pago"
              ? token("--tinta")
              : token("--tinta-suave");
        const grad = c.createLinearGradient(x, y, u, v);
        grad.addColorStop(0, color);
        grad.addColorStop(0.48, token("--tinta-tenue"));
        grad.addColorStop(1, color);
        return [{ x, y, u, v, puntos, curva, color, grad, peso, tipo }];
      });
      function pintar(t: number) {
        if (!canvas.isConnected) return;
        c.clearRect(0, 0, r.width, r.height);
        for (const {
          x,
          y,
          u,
          v,
          puntos: [x1, y1, x2, y2],
          curva,
          color,
          grad,
          peso,
          tipo,
        } of rutas) {
          c.strokeStyle = color;
          c.globalAlpha = peso ? 0.36 : 0.15;
          c.lineWidth = 2 + Math.sqrt(peso) * 16;
          c.stroke(curva);
          c.globalAlpha = peso ? 0.88 : 0.24;
          c.lineWidth = 1.25;
          c.strokeStyle = grad;
          c.stroke(curva);
          c.globalAlpha = 1;
          const n = Math.ceil(peso * 14);
          for (let i = 0; i < n; i++) {
            const f =
              tipo === "bloqueo"
                ? Math.min(1, t / 950)
                : ((i + 0.5) / n + t / 2600) % 1;
            const h = 1 - f;
            const pos = (a: number, b: number, d: number, e: number) =>
              a * h ** 3 + 3 * b * h * h * f + 3 * d * h * f * f + e * f ** 3;
            c.fillStyle = tipo === "bloqueo" ? color : token("--tinta");
            if (i === 0 && tipo !== "bloqueo" && t < 2000) {
              const brillo = c.createLinearGradient(x, y, u, v);
              const posicion = t / 2000;
              brillo.addColorStop(Math.max(0, posicion - 0.2), "transparent");
              brillo.addColorStop(posicion, token("--superficie"));
              brillo.addColorStop(Math.min(1, posicion + 0.2), "transparent");
              c.strokeStyle = brillo;
              c.lineWidth = 2;
              c.stroke(curva);
            }
            c.beginPath();
            c.arc(
              pos(x, x1, x2, u),
              pos(y, y1, y2, v),
              tipo === "bloqueo" ? 4 : 2,
              0,
              Math.PI * 2,
            );
            c.fill();
          }
        }
        if (
          !pausa &&
          rutas.some(
            (r) =>
              (r.peso && r.tipo !== "bloqueo") ||
              (r.tipo === "bloqueo" && t < 960),
          )
        )
          cuadro = requestAnimationFrame((tiempo) => pintar(tiempo - inicio));
      }
      // Refrescar la página con la misma alerta no repite el bloqueo.
      const inicio = recorrido.current ?? performance.now();
      recorrido.current = inicio;
      pintar(pausa ? 1300 : performance.now() - inicio);
    }
    const dejarTema = observarTema(() => trazar(lienzo, ctx));
    const observador = new ResizeObserver(() => trazar(lienzo, ctx));
    observador.observe(caja);
    for (const nodo of nodos.values()) observador.observe(nodo);
    return () => {
      dejarTema();
      observador.disconnect();
      cancelAnimationFrame(cuadro);
    };
  }, [canales, pausa]);
  return (
    <canvas
      aria-label={
        canales[0]?.tipo === "bloqueo"
          ? "Intento detenido antes del pago"
          : "Flujo de cupos y pagos. Desglose en la tabla de enlaces."
      }
      ref={ref}
    />
  );
}
