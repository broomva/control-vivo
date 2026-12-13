import {
  leerTablero,
  listarPagos,
  listarRecibidos,
} from "@control-vivo/kernel";
import { leerDetalle } from "@/lib/atlas/datos";
import { casosMesa, type Lecturas } from "@/lib/grafo/mesa";
import { WORKSPACE_DEMO } from "@/lib/sesion";
import { GrafoSecop } from "./publico";

async function leerMesa(id: string): Promise<Lecturas> {
  const [tablero, detalle, pagos, recibidos] = await Promise.all([
    leerTablero(id),
    leerDetalle(id),
    listarPagos(id),
    listarRecibidos(id),
  ]);
  return { tablero, detalle, pagos, recibidos };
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
  return GrafoSecop({ espacio: workspaceId, entidad, mesa });
}
