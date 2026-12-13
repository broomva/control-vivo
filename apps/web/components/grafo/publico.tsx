import { type Caso, rastreable } from "@/lib/grafo/modelo";
import { casosSecop, corte } from "@/lib/grafo/secop";
import { GrafoDiferido } from "./diferido";

const publicos = casosSecop();
const reservados = casosSecop(true);

// La búsqueda bajo demanda solo conoce la proyección pública del corte.
// No recibe argumentos ni captura lecturas del espacio de trabajo.
async function cargarPublicos() {
  "use server";
  return publicos;
}

async function cargarReservados() {
  "use server";
  return reservados;
}

export function GrafoSecop({
  espacio,
  entidad,
  mesa = [],
  reservaPersonas = false,
}: {
  espacio?: string;
  entidad?: string;
  mesa?: Caso[];
  reservaPersonas?: boolean;
} = {}) {
  const casos = reservaPersonas ? reservados : publicos;
  const inicial =
    (entidad ? casos.find((c) => c.entidad === entidad) : undefined) ??
    casos.find((c) => c.rubro && rastreable(c)) ??
    casos[0];
  return (
    <GrafoDiferido
      key={`${espacio ?? ""}:${entidad ?? ""}`}
      corte={corte}
      inicial={inicial}
      posicion={casos.indexOf(inicial)}
      cantidad={casos.length}
      cargarPublicos={reservaPersonas ? cargarReservados : cargarPublicos}
      mesa={mesa}
    />
  );
}
