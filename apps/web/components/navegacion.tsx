"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ENLACES = [
  { href: "/mesa", texto: "Tablero" },
  { href: "/mesa/acciones", texto: "Acciones" },
  { href: "/mesa/alertas", texto: "Alertas" },
  { href: "/mesa/espina", texto: "Espina" },
  { href: "/mesa/atlas", texto: "Atlas" },
] as const;

export function Navegacion() {
  const ruta = usePathname();
  return (
    <nav aria-label="Mesa de Control" className="flex flex-wrap gap-1">
      {ENLACES.map((enlace) => {
        const activo = ruta === enlace.href;
        return (
          <Link
            key={enlace.href}
            href={enlace.href}
            aria-current={activo ? "page" : undefined}
            className={`inline-flex h-9 items-center rounded-full px-2 text-[13px] font-medium sm:px-4 sm:text-[14px] ${
              activo ? "bg-tinta text-white" : "text-tinta-suave hover:bg-tenue"
            }`}
          >
            {enlace.texto}
          </Link>
        );
      })}
    </nav>
  );
}
