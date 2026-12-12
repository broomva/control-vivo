"use client";
import { type Ref, useEffect, useMemo, useState } from "react";
import { conexiones } from "@/lib/atlas/fondo";
import { compactar, type fondos, titulos } from "@/lib/atlas/fondos";
import type { Capa } from "@/lib/atlas/sismo";
import { formatearCop as cop } from "@/lib/formato";
import { Pesos } from "./base";
import { Cintas } from "./cintas";

type Red = ReturnType<typeof fondos>;
export function Selector({
  ref,
  capas,
  red,
  seleccion,
  elegir,
}: {
  ref?: Ref<HTMLSelectElement>;
  capas: Capa[];
  red: Red;
  seleccion: string;
  elegir: (id: string) => void;
}) {
  return (
    <select
      ref={ref}
      aria-label="Seguir el peso por nodo"
      value={seleccion}
      onChange={(e) => elegir(e.target.value)}
    >
      <option value="">Todos los recorridos</option>
      {capas.map((c) => (
        <optgroup key={c} label={titulos[c]}>
          {red.nodos
            .filter((n) => n.capa === c && n.valorCop !== "0")
            .map((n) => (
              <option key={n.id} value={n.id}>
                {n.etiqueta}
              </option>
            ))}
        </optgroup>
      ))}
      {seleccion.startsWith("grupo:") && (
        <option value={seleccion}>Otros · {seleccion.slice(6)}</option>
      )}
    </select>
  );
}

export function useDiagrama(red: Red, capas: Capa[], seleccion: string) {
  const [movil, ajustar] = useState(false);
  useEffect(() => {
    const medio = matchMedia("(max-width: 860px)");
    const adaptar = () => ajustar(medio.matches);
    adaptar();
    medio.addEventListener("change", adaptar);
    return () => medio.removeEventListener("change", adaptar);
  }, []);
  return useMemo(() => {
    const { pasos, columnas, porNodo } = compactar(
      red,
      capas,
      seleccion,
      movil ? 3 : 5,
    );
    const foco = columnas.flat().find((n) => n.id === seleccion);
    const ids = foco ? porNodo.get(foco.id) : undefined;
    const { visibles, rutas } = conexiones(pasos, seleccion);
    // Cuando hay contratos, la selección exige además una coincidencia
    // de identificadores. Evita iluminar rutas que solo comparten modalidad.
    if (ids?.size) {
      const coincide = (items: Set<string>) =>
        [...items].some((id) => ids.has(id));
      for (const paso of rutas) if (!coincide(paso.ids)) rutas.delete(paso);
      for (const id of visibles)
        if (!coincide(porNodo.get(id) ?? new Set())) visibles.delete(id);
    }
    return { pasos, columnas, foco, ids, visibles, rutas, capas };
  }, [red, capas, seleccion, movil]);
}
export function Diagrama({
  vista,
  total,
  elegir,
}: {
  vista: ReturnType<typeof useDiagrama>;
  total: string;
  elegir: (id: string) => void;
}) {
  const { pasos, columnas, foco, visibles, rutas, capas } = vista;
  const pagado = columnas
    .at(-1)
    ?.find((n) => n.etiqueta.toLowerCase() === "pagado")?.id;
  return (
    <div
      className="sankey trama"
      style={{ gridTemplateColumns: `repeat(${capas.length},minmax(0,1fr))` }}
    >
      <Cintas
        pasos={pasos}
        total={total}
        rutas={foco ? rutas : undefined}
        pagado={pagado}
      />
      {columnas.map((columna, i) => (
        <section key={capas[i]}>
          <h2 className="rotulo">{titulos[capas[i]]}</h2>
          {columna.map((n) => (
            <button
              type="button"
              key={n.id}
              className={`${!foco || visibles.has(n.id) ? "" : "apagado"} ${n.id === pagado ? "pagado" : ""}`}
              data-fondo={n.id}
              title={`${n.etiqueta} · ${cop(n.valorCop)}`}
              aria-pressed={n.id === foco?.id}
              onClick={() => elegir(n === foco ? "" : n.id)}
            >
              <span>{n.etiqueta}</span>
              <strong>
                <Pesos valor={n.valorCop} />
              </strong>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}
