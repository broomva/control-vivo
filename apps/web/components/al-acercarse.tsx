"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

export function AlAcercarse({
  children,
  aviso,
  altura,
}: {
  children: ReactNode;
  aviso: string;
  altura: number;
}) {
  const [visible, mostrar] = useState(false);
  const zona = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!zona.current || !("IntersectionObserver" in window)) {
      mostrar(true);
      return;
    }
    const observador = new IntersectionObserver(
      ([entrada]) => {
        if (entrada.isIntersecting) {
          mostrar(true);
          observador.disconnect();
        }
      },
      { rootMargin: "180px" },
    );
    observador.observe(zona.current);
    return () => observador.disconnect();
  }, []);
  return (
    <div ref={zona} style={{ minHeight: altura }}>
      {visible ? children : <p>{aviso}</p>}
    </div>
  );
}
