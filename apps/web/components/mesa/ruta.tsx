"use client";
import { useState } from "react";
import { Diagrama, Selector, useDiagrama } from "@/components/atlas/diagrama";
import type { fondos } from "@/lib/atlas/fondos";
import type { Capa } from "@/lib/atlas/sismo";
import { formatearCop } from "@/lib/formato";

export function Ruta({
  red,
  capas,
  total,
}: {
  red: ReturnType<typeof fondos>;
  capas: Capa[];
  total: string;
}) {
  const [seleccion, elegir] = useState("");
  const vista = useDiagrama(red, capas, seleccion);
  const foco = vista.foco;
  return (
    <div className="atlas mv-sankey">
      <div className="herramientas">
        <span aria-live="polite">
          {foco
            ? `${foco.etiqueta} · ${formatearCop(foco.valorCop)} · ${vista.ids?.size} contratos`
            : "Selecciona un nodo para seguir el dinero."}
        </span>
        <Selector
          red={red}
          capas={capas}
          seleccion={foco?.id ?? ""}
          elegir={elegir}
        />
      </div>
      <Diagrama vista={vista} total={total} elegir={elegir} />
    </div>
  );
}
