import { PERFIL } from "../../../../scripts/datos/rubros";

// La prueba contrasta el módulo con la huella Git de la reproducción.
// Al cliente solo se envían el nombre publicado y los puntos básicos.
export const rubrosSimulados = PERFIL.map(([, nombre, , , , bps]) => ({
  nombre,
  bps,
}));
