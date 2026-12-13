import Link from "next/link";
import type { ReactNode } from "react";
import { Movimiento } from "./base";
import "@/app/atlas/atlas.css";

export const ciudadanas = {
  flujo: ["Flujo", "Sigue el peso"],
  territorio: ["Territorio", "Contratos por municipio"],
  proveedores: ["Proveedores", "Señales de proveedores"],
};
export const internas = {
  fondo: ["Flujo del fondo", "Flujo del fondo"],
  cobertura: ["Cobertura", "Cobertura municipal"],
  ontologia: ["Ontología", "Objetos y acciones"],
  espina: ["Espina", "Cadena de eventos"],
};
export function Vistas({
  vista,
  fuente,
  children,
}: {
  vista: keyof typeof ciudadanas | keyof typeof internas;
  fuente: ReactNode;
  children: ReactNode;
}) {
  const mesa = Object.hasOwn(internas, vista);
  const opciones = mesa ? internas : ciudadanas;
  const ruta = mesa ? "/mesa/atlas" : "/atlas";
  return (
    <div className="atlas">
      <Movimiento>
        <nav className="vistas" aria-label="Vistas del Atlas">
          {Object.entries(opciones).map(([clave, [nombre]]) => (
            <Link
              key={clave}
              href={`${ruta}?vista=${clave}`}
              aria-current={clave === vista ? "page" : undefined}
            >
              {clave === "fondo" ? (
                <>
                  <span className="sm:hidden">Fondo</span>
                  <span className="max-sm:hidden">{nombre}</span>
                </>
              ) : (
                nombre
              )}
            </Link>
          ))}
        </nav>
        <div className="encabezado">
          <h1>{{ ...ciudadanas, ...internas }[vista][1]}</h1>
          {fuente}
        </div>
        {children}
        <Link className="cruce" href={mesa ? "/atlas" : "/mesa/atlas"}>
          {mesa
            ? "Ver contratos públicos en el Atlas ciudadano"
            : "Ver el flujo del fondo en la Mesa de Control"}{" "}
          →
        </Link>
      </Movimiento>
    </div>
  );
}
