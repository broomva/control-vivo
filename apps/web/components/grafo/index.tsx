import {
  leerTablero,
  listarPagos,
  listarRecibidos,
} from "@control-vivo/kernel";
import { leerDetalle } from "@/lib/atlas/datos";
import { casosMesa, type Lecturas } from "@/lib/grafo/mesa";
import { rastreable } from "@/lib/grafo/modelo";
import { casosSecop, corte } from "@/lib/grafo/secop";
import { sesionMesa } from "@/lib/mesa";
import { WORKSPACE_DEMO } from "@/lib/sesion";
import { Explorador } from "./explorador";

async function leerMesa(id: string): Promise<Lecturas> {
  const [tablero, detalle, pagos, recibidos] = await Promise.all([
    leerTablero(id),
    leerDetalle(id),
    listarPagos(id),
    listarRecibidos(id),
  ]);
  return { tablero, detalle, pagos, recibidos };
}

const publicos = casosSecop();

// La Mesa refresca sus lecturas con frecuencia. El corte completo solo se
// transmite al explorar otro expediente. Nunca se incluyen datos del espacio.
async function cargarPublicos() {
  "use server";
  await sesionMesa();
  return publicos;
}

// Ambos montajes son de servidor. Atlas ya leyó el espacio de la sesión.
export async function GrafoActores({
  workspaceId,
  lecturas,
  entidad = "",
}: {
  workspaceId?: string;
  lecturas?: Lecturas;
  entidad?: string;
}) {
  const datos =
    workspaceId && workspaceId !== WORKSPACE_DEMO
      ? (lecturas ?? (await leerMesa(workspaceId)))
      : undefined;
  const mesa =
    datos && datos.tablero?.workspaceId === workspaceId ? casosMesa(datos) : [];
  const inicial =
    (entidad ? publicos.find((c) => c.entidad === entidad) : undefined) ??
    publicos.find((c) => c.rubro && rastreable(c)) ??
    publicos[0];
  return (
    <Explorador
      key={`${workspaceId ?? ""}:${entidad}`}
      corte={corte}
      inicial={inicial}
      posicion={publicos.indexOf(inicial)}
      cantidad={publicos.length}
      cargarPublicos={cargarPublicos}
      mesa={mesa}
    />
  );
}
