import { z } from "zod";
import { definirAccion, ROLES } from "./contrato";

/** Acción mínima para comprobar el ejecutor, la espina y la idempotencia. */
export const sistemaPing = definirAccion({
  id: "sistema.ping",
  titulo: "Comprobar el sistema",
  descripcion:
    "Deja una nota en la espina. Sirve para verificar el ejecutor de punta a punta.",
  pieza: 6,
  roles: ROLES.filter((rol) => rol !== "auditor"),
  entrada: z.object({ nota: z.string().min(1).max(200) }),
});

export const ACCIONES_SISTEMA = [sistemaPing];
