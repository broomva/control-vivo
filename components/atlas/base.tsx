"use client";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { formatearCop } from "@/lib/formato";

const iconos = {
  flujo: "M2 6H7C12 6 12 18 17 18H22 M2 18H7C12 18 12 6 17 6H22 M2 12H22",
  territorio: "M3 6L9 3L15 6L21 3V18L15 21L9 18L3 21Z M9 3V18M15 6V21",
  ontologia:
    "M5 16L10 7M14 7L19 16M8 19H16 M15 5A3 3 0 1 1 9 5A3 3 0 1 1 15 5 M8 19A3 3 0 1 1 2 19A3 3 0 1 1 8 19 M22 19A3 3 0 1 1 16 19A3 3 0 1 1 22 19",
  espina:
    "M9 14L15 8M7 10L4 13A5 5 0 0 0 11 20L14 17M10 7L13 4A5 5 0 0 1 20 11L17 14",
  actor: "M2 9L12 3L22 9ZM4 21H20M6 12V18M12 12V18M18 12V18",
  pago: "M3 12L9 18L21 5",
  bloqueo: "M8 2H16L22 8V16L16 22H8L2 16V8ZM8 12H16",
};
export function Icono({ tipo }: { tipo: keyof typeof iconos }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={iconos[tipo]} />
    </svg>
  );
}
const Pausa = createContext(true);
export function usePausa() {
  return useContext(Pausa);
}
export function Movimiento({ children }: { children: ReactNode }) {
  const [reducir, cambiar] = useState(true);
  const [manual, pausar] = useState(false);
  useEffect(() => {
    const medio = matchMedia("(prefers-reduced-motion: reduce)");
    const actualizar = () => cambiar(medio.matches);
    actualizar();
    medio.addEventListener("change", actualizar);
    return () => medio.removeEventListener("change", actualizar);
  }, []);
  const pausa = reducir || manual;
  return (
    <Pausa.Provider value={pausa}>
      <div data-pausa={pausa} className="contenido">
        <button
          type="button"
          disabled={reducir}
          aria-pressed={pausa}
          className="pausa"
          onClick={() => pausar(!manual)}
        >
          <span aria-hidden="true">{pausa ? "▷" : "Ⅱ"}</span>
          <span className="max-sm:sr-only">
            {reducir ? " Sin movimiento" : manual ? " Animar" : " Pausar"}
          </span>
        </button>
        {children}
      </div>
    </Pausa.Provider>
  );
}

export function Pesos({ valor }: { valor: string }) {
  const [actual, mostrar] = useState(valor);
  const previo = useRef(valor);
  const pausa = usePausa();
  useEffect(() => {
    const inicio = BigInt(previo.current);
    const fin = BigInt(valor);
    previo.current = valor;
    if (pausa || inicio === fin) {
      mostrar(valor);
      return;
    }
    let cuadro = 0;
    const desde = performance.now();
    function pintar(t: number) {
      const avance = Math.min(1, Math.max(0, (t - desde) / 560));
      mostrar(
        String(
          inicio +
            ((fin - inicio) *
              BigInt(Math.round((1 - (1 - avance) ** 3) * 1000))) /
              1000n,
        ),
      );
      if (avance < 1) cuadro = requestAnimationFrame(pintar);
    }
    cuadro = requestAnimationFrame(pintar);
    return () => cancelAnimationFrame(cuadro);
  }, [valor, pausa]);
  return <span className="cifra">{formatearCop(actual)}</span>;
}

// El lienzo necesita el color resuelto de light-dark(). Leer cada token una
// sola vez por trazado, nunca en cada fotograma de las partículas.
export function coloresLienzo(canvas: HTMLCanvasElement) {
  const colores = new Map<string, string>();
  return (nombre: string) => {
    const guardado = colores.get(nombre);
    if (guardado) return guardado;
    const previo = canvas.style.color;
    canvas.style.color = `var(${nombre})`;
    const color = getComputedStyle(canvas).color;
    canvas.style.color = previo;
    colores.set(nombre, color);
    return color;
  };
}

export function observarTema(dibujar: () => void) {
  const tema = matchMedia("(prefers-color-scheme: dark)");
  const raiz = new MutationObserver(dibujar);
  raiz.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  tema.addEventListener("change", dibujar);
  return () => {
    tema.removeEventListener("change", dibujar);
    raiz.disconnect();
  };
}
