import { defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";
import { estadoAgente } from "../lib/estado";
import type { SnapshotTablero } from "../lib/simulacion";

export default defineTool({
  description:
    "Consulta el tablero vigente de Control Vivo (GET /api/lecturas/tablero): total comprometido, rubros con topes dinámicos recalculados en COP enteros, saldos apartada/contratada/pagada, cupo disponible, sin respaldo y conteo de alertas abiertas.",
  inputSchema: z.object({}),
  async execute() {
    const respuesta = await leerLectura<SnapshotTablero>(
      "/api/lecturas/tablero",
    );
    if (respuesta.ok && respuesta.datos) {
      const tablero = respuesta.datos;
      estadoAgente.update((actual) => ({
        ...actual,
        ultimoTablero: tablero,
      }));
    }
    return respuesta;
  },
});
