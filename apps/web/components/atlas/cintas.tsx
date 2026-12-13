"use client";
import { useEffect, useRef, useState } from "react";
import type { Paso } from "@/lib/atlas/fondos";
import {
  formatearCop,
  formatearPorcentaje,
  proporcionBps,
} from "@/lib/formato";
import { coloresLienzo, observarTema, usePausa } from "./base";

export function Cintas({
  pasos,
  total,
  rutas: resaltadas,
  pagado,
}: {
  pasos: Paso[];
  total: string;
  rutas?: Set<Paso>;
  pagado?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pausa = usePausa();
  const [info, mostrar] = useState<{ x: number; y: number; paso: Paso }>();
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    const caja = canvas?.parentElement;
    if (!ctx || !canvas || !caja) return;
    let frame = 0;
    const nodos = new Map(
      [...caja.querySelectorAll<HTMLElement>("[data-fondo]")].map((n) => [
        n.dataset.fondo,
        n,
      ]),
    );
    let rutas: { linea: Path2D; ancho: number; paso: Paso }[] = [];
    const dibujar = () => {
      if (!canvas.isConnected) return;
      const token = coloresLienzo(canvas);
      const tinta = token("--tinta");
      cancelAnimationFrame(frame);
      const rect = canvas.getBoundingClientRect(),
        dpr = Math.min(2, devicePixelRatio);
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.scale(dpr, dpr);
      const vertical = matchMedia("(max-width: 860px)").matches;
      const factor = vertical ? 48 : 68;
      const trazos = pasos
        .flatMap((paso) => {
          const a = nodos.get(paso.origen)?.getBoundingClientRect(),
            b = nodos.get(paso.destino)?.getBoundingClientRect();
          if (!a || !b) return [];
          const x = (vertical ? a.x + a.width / 2 : a.right) - rect.x;
          const y = (vertical ? a.bottom : a.y + a.height / 2) - rect.y;
          const u = (vertical ? b.x + b.width / 2 : b.left) - rect.x;
          const v = (vertical ? b.top : b.y + b.height / 2) - rect.y;
          const x1 = vertical ? x : (x + u) / 2,
            y1 = vertical ? (y + v) / 2 : y,
            x2 = vertical ? u : x1,
            y2 = vertical ? y1 : v;
          const linea = new Path2D();
          linea.moveTo(x, y);
          linea.bezierCurveTo(x1, y1, x2, y2, u, v);
          const ancho = Math.max(
            1,
            (proporcionBps(paso.valorCop, total) * factor) / 10000,
          );
          const velocidad =
            paso.pagadoCop === null
              ? null
              : proporcionBps(paso.pagadoCop, paso.valorCop) / 10000;
          const activo = !resaltadas || resaltadas.has(paso);
          const color =
            paso.destino === pagado
              ? token("--tinta")
              : velocidad
                ? token("--tinta-suave")
                : token("--tinta-tenue");
          const grad = ctx.createLinearGradient(x, y, u, v);
          grad.addColorStop(0, color);
          grad.addColorStop(0.48, token("--croma-border-strong"));
          grad.addColorStop(1, color);
          return [
            {
              paso,
              linea,
              ancho,
              activo,
              grad,
              velocidad,
              x,
              y,
              u,
              v,
              x1,
              y1,
              x2,
              y2,
            },
          ];
        })
        .sort(
          (a, b) => Number(a.activo) - Number(b.activo) || b.ancho - a.ancho,
        );
      rutas = trazos;
      const inicio = performance.now();
      const pintar = (t: number) => {
        ctx.clearRect(0, 0, rect.width, rect.height);
        for (const r of trazos) {
          ctx.lineWidth = r.ancho;
          ctx.strokeStyle = r.grad;
          ctx.globalAlpha = r.activo ? 0.55 : 0.055;
          ctx.stroke(r.linea);
          if (!r.activo) continue;
          ctx.lineWidth = 1;
          ctx.globalAlpha = 0.85;
          ctx.stroke(r.linea);
          if (
            r.paso.cambio !== undefined &&
            (!r.paso.cambio || pausa || t - inicio >= 1450)
          )
            continue;
          if (r.velocidad === null) continue;
          ctx.fillStyle = tinta;
          const n = Math.ceil(r.ancho / 7);
          for (let i = 0; i < n; i++) {
            const f = r.paso.cambio
              ? (t - inicio) / 1450
              : r.velocidad
                ? ((i + 0.25) / n + ((t - inicio) * r.velocidad) / 1450) % 1
                : Math.min(0.82, (t - inicio) / 900);
            const h = 1 - f;
            const pos = (a: number, b: number, c: number, d: number) =>
              h ** 3 * a + 3 * h * h * f * b + 3 * h * f * f * c + f ** 3 * d;
            ctx.beginPath();
            ctx.arc(
              pos(r.x, r.x1, r.x2, r.u),
              pos(r.y, r.y1, r.y2, r.v),
              2,
              0,
              Math.PI * 2,
            );
            ctx.fill();
            if (!r.velocidad) break;
          }
        }
        if (
          !pausa &&
          trazos.some(
            (r) =>
              r.activo &&
              (r.paso.cambio === undefined
                ? r.velocidad || t - inicio < 900
                : r.paso.cambio && t - inicio < 1450),
          )
        )
          frame = requestAnimationFrame(pintar);
      };
      pintar(inicio + (pausa ? 900 : 0));
    };
    const mover = (evento: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = evento.clientX - rect.x,
        y = evento.clientY - rect.y;
      ctx.save();
      ctx.resetTransform();
      const ruta = rutas.findLast((r) => {
        ctx.lineWidth = Math.max(r.ancho, 9);
        return ctx.isPointInStroke(r.linea, x, y);
      });
      ctx.restore();
      mostrar(
        ruta
          ? {
              x: Math.max(6, Math.min(x + 8, rect.width - 222)),
              y: Math.max(8, y - 78),
              paso: ruta.paso,
            }
          : undefined,
      );
    };
    const ocultar = () => mostrar(undefined);
    canvas.addEventListener("pointermove", mover);
    canvas.addEventListener("pointerleave", ocultar);
    const dejarTema = observarTema(dibujar);
    const observador = new ResizeObserver(dibujar);
    observador.observe(caja);
    for (const nodo of nodos.values()) observador.observe(nodo);
    return () => {
      cancelAnimationFrame(frame);
      dejarTema();
      observador.disconnect();
      canvas.removeEventListener("pointermove", mover);
      canvas.removeEventListener("pointerleave", ocultar);
    };
  }, [pasos, pausa, total, resaltadas, pagado]);
  return (
    <>
      <canvas
        aria-label="Recorrido de los fondos. Desglose en la tabla de enlaces."
        ref={ref}
      />
      {info && pasos.includes(info.paso) && (
        <div className="glosa" style={{ top: info.y, left: info.x }}>
          <strong>{formatearCop(info.paso.valorCop)}</strong>
          <br />
          {info.paso.cambio === undefined && (
            <>
              {info.paso.contratos}{" "}
              {info.paso.contratos === 1 ? "contrato" : "contratos"} ·{" "}
            </>
          )}
          {formatearPorcentaje(proporcionBps(info.paso.valorCop, total))}
        </div>
      )}
    </>
  );
}
