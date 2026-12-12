import { defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";

export default defineTool({
  description:
    "Consulta el tablero vigente de Control Vivo (GET /api/lecturas/tablero): total comprometido, rubros con topes dinámicos recalculados en COP enteros, saldos apartada/contratada/pagada, cupo disponible, sin respaldo y conteo de alertas abiertas.",
  inputSchema: z.object({}),
  async execute() {
    return leerLectura("/api/lecturas/tablero");
  },
});
