"use client";

import { useEffect } from "react";

/**
 * Botón de imprimir o guardar en PDF. Antes de imprimir abre cada fracción
 * para que sus eventos salgan en el papel.
 */
export function Imprimir() {
  useEffect(() => {
    const abrir = () => {
      for (const detalle of document.querySelectorAll("details")) {
        detalle.open = true;
      }
    };
    window.addEventListener("beforeprint", abrir);
    return () => window.removeEventListener("beforeprint", abrir);
  }, []);
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex h-9 items-center rounded-full bg-tinta px-4 text-[14px] font-semibold text-white active:scale-[0.97]"
    >
      Imprimir o guardar en PDF
    </button>
  );
}
