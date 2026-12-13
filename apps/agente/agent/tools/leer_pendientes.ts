import { defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";

export default defineTool({
  description:
    "Consulta pendientes operativos (GET /api/lecturas/pendientes): asignaciones abiertas (apartada o contratada) con saldo por pagar, y facturas en estado registrada o en_revision.",
  inputSchema: z.object({}),
  async execute() {
    return leerLectura("/api/lecturas/pendientes");
  },
});
