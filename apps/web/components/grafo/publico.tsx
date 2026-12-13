import { type Caso, rastreable } from "@/lib/grafo/modelo";
import { casosSecop, corte } from "@/lib/grafo/secop";
import { GrafoDiferido } from "./diferido";

const publicos = casosSecop();

// La búsqueda bajo demanda solo conoce la proyección pública del corte.
// No recibe argumentos ni captura lecturas del espacio de trabajo.
async function cargarPublicos() {
  "use server";
  return publicos;
}

export function GrafoSecop({
  espacio,
  entidad,
  mesa = [],
}: {
  espacio?: string;
  entidad?: string;
  mesa?: Caso[];
} = {}) {
  const inicial =
    (entidad ? publicos.find((c) => c.entidad === entidad) : undefined) ??
    publicos.find((c) => c.rubro && rastreable(c)) ??
    publicos[0];
  return (
    <GrafoDiferido
      key={`${espacio ?? ""}:${entidad ?? ""}`}
      corte={corte}
      inicial={inicial}
      posicion={publicos.indexOf(inicial)}
      cantidad={publicos.length}
      cargarPublicos={cargarPublicos}
      mesa={mesa}
    />
  );
}
