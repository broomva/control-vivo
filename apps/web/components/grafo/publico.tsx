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

function seleccionarCaso(casos: Caso[], contrato?: string, entidad?: string) {
  return (
    (contrato ? casos.find((c) => c.id === contrato) : undefined) ??
    (entidad ? casos.find((c) => c.entidad === entidad) : undefined) ??
    casos.find((c) => c.rubro && rastreable(c)) ??
    casos[0]
  );
}

const ejemplos = [
  ...Map.groupBy(
    reservados.filter((c) => c.rubro && rastreable(c)),
    (c) => c.rubro,
  ).values(),
]
  .slice(0, 5)
  .map(([c]) => c);

export function recorridoSecop(
  corteDatos: string,
  contrato?: string,
  entidad?: string,
) {
  if (corteDatos !== corte) return null;
  const caso = seleccionarCaso(reservados, contrato, entidad);
  if (!caso) return null;
  // Un enlace a un contrato que no está en este corte no muestra otro en
  // silencio: la vista lo dice antes de presentar el reemplazo.
  const contratoAusente =
    contrato && caso.id !== contrato ? contrato : undefined;
  return {
    caso,
    contratoAusente,
    ejemplos: [caso, ...ejemplos.filter((c) => c.id !== caso.id)],
  };
}

export function GrafoSecop({
  espacio,
  entidad,
  contrato,
  mesa = [],
  reservaPersonas = false,
}: {
  espacio?: string;
  entidad?: string;
  contrato?: string;
  mesa?: Caso[];
  reservaPersonas?: boolean;
} = {}) {
  const casos = reservaPersonas ? reservados : publicos;
  const inicial = seleccionarCaso(casos, contrato, entidad);
  return (
    <GrafoDiferido
      key={`${espacio ?? ""}:${entidad ?? ""}:${contrato ?? ""}`}
      corte={corte}
      inicial={inicial}
      posicion={casos.indexOf(inicial)}
      cantidad={casos.length}
      cargarPublicos={reservaPersonas ? cargarReservados : cargarPublicos}
      mesa={mesa}
    />
  );
}
