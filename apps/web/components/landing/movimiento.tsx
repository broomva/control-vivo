"use client";
import { useEffect, useRef } from "react";
import { prepararMapa, type Sedes } from "./mapa";

const limitar = (v: number) => Math.max(0, Math.min(1, v));
function suave(v: number) {
  const t = limitar(v);
  return t * t * (3 - 2 * t);
}
function entre(a: number, b: number, p: number) {
  return a + (b - a) * p;
}

// Un solo personaje. Durante los cortes se interpola entre la última
// posición de un plano fijo y la primera del siguiente.
function destino(plano: HTMLElement, pasos: HTMLElement[], p: number) {
  const rect = plano.getBoundingClientRect();
  const t = p * (pasos.length - 1);
  const i = Math.floor(t);
  const a = pasos[i].getBoundingClientRect();
  const b = (pasos[i + 1] ?? pasos[i]).getBoundingClientRect();
  const k = suave((t - i - 0.28) / 0.44);
  return {
    x: entre(a.x + a.width / 2, b.x + b.width / 2, k),
    y: entre(a.y + a.height / 2, b.y + b.height / 2, k) - rect.y,
  };
}

export function Movimiento({ sedes }: { sedes: Sedes }) {
  const robot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const guia = robot.current;
    const raiz = guia?.closest("main");
    const canvas = raiz?.querySelector("canvas");
    if (!guia || !raiz || !canvas) return;
    // El fragmento de los enlaces antiguos nunca se envía al servidor.
    function conservarAncla() {
      if (location.hash === "#vista")
        location.replace(`/vista${location.search}#vista`);
    }
    conservarAncla();
    const media = matchMedia(
      "(prefers-reduced-motion: reduce), (max-height: 620px)",
    );
    const abortar = new AbortController();
    const planos = Array.from(raiz.querySelectorAll("section"), (seccion) => {
      const plano = seccion.querySelector<HTMLElement>(
        ".cv-plano",
      ) as HTMLElement;
      const pasos = Array.from(
        plano.querySelectorAll<HTMLElement>("[data-guia]"),
      );
      const acciones = Array.from(
        plano.querySelectorAll<HTMLElement>("[data-accion]"),
      );
      const imagen = plano.querySelector<HTMLElement>("[data-foto]");
      return { seccion, plano, pasos, acciones, imagen };
    });
    let mapa: ((p: number) => void) | undefined;
    let cuadro = 0;
    function pintar() {
      cuadro = 0;
      let x = 0,
        y = 0;
      for (const { seccion, plano, pasos, acciones, imagen } of planos) {
        const { top, bottom, height } = seccion.getBoundingClientRect();
        if (bottom < 0 || top > innerHeight) continue;
        const alto = plano.offsetHeight;
        const p =
          media.matches || height - alto < 1
            ? 1
            : limitar(-top / Math.max(1, height - alto));
        plano.style.setProperty("--p", String(p));
        if (imagen) {
          const f = Math.round(p * 15);
          imagen.style.setProperty("--x", String(f % 4));
          imagen.style.setProperty("--y", String(Math.floor(f / 4)));
        }
        if (seccion.id === "inicio") mapa?.(media.matches ? 0 : p);
        if (media.matches) continue;
        const activo = Math.round(p * (acciones.length - 1));
        acciones.forEach((a, i) => {
          a.toggleAttribute("data-activa", i === activo);
        });
        const objetivo = destino(
          plano,
          pasos.filter((paso) => paso.offsetWidth > 0),
          p,
        );
        const k = suave(1 - top / alto);
        x = entre(x, objetivo.x, k);
        y = entre(y, objetivo.y, k);
      }
      // Al pasar los créditos, la guía sale junto con el plano final.
      const fin = planos[planos.length - 1].plano.getBoundingClientRect();
      y += Math.min(0, fin.top);
      if (guia) {
        guia.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%)`;
        guia.style.visibility = "visible";
      }
    }
    function programar() {
      if (!cuadro) cuadro = requestAnimationFrame(pintar);
    }
    const cercania = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas)
          if (e.isIntersecting) {
            e.target.setAttribute("data-cerca", "");
            cercania.unobserve(e.target);
          }
      },
      { rootMargin: "50% 0px" },
    );
    const cambios = new ResizeObserver(programar);
    for (const { plano, imagen } of planos) {
      cambios.observe(plano);
      if (imagen) cercania.observe(imagen);
    }
    prepararMapa(canvas, sedes, abortar.signal)
      .then((pintor) => {
        if (!abortar.signal.aborted) {
          mapa = pintor;
          programar();
        }
      })
      .catch(() => {
        if (!abortar.signal.aborted) canvas.hidden = true;
      });
    const opciones = { signal: abortar.signal, passive: true };
    window.addEventListener("hashchange", conservarAncla, opciones);
    window.addEventListener("scroll", programar, opciones);
    window.addEventListener("resize", programar, opciones);
    media.addEventListener("change", programar, opciones);
    programar();
    return () => {
      abortar.abort();
      cambios.disconnect();
      cercania.disconnect();
      cancelAnimationFrame(cuadro);
    };
  }, [sedes]);
  return (
    <div className="cv-robot" aria-hidden="true" ref={robot}>
      <svg aria-hidden="true" viewBox="0 0 56 56" fill="none">
        <path d="M28 14V7" stroke="currentColor" strokeWidth="3" />
        <circle cx="28" cy="6" r="4" fill="currentColor" />
        <rect x="2" y="24" width="52" height="14" rx="6" fill="currentColor" />
        <rect
          x="7"
          y="12"
          width="42"
          height="36"
          rx="15"
          fill="white"
          stroke="currentColor"
          strokeWidth="2"
        />
        <rect x="12" y="18" width="32" height="23" rx="10" fill="#141427" />
        <path
          d="M22 27v5m12-5v5"
          stroke="#c1c8ff"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
