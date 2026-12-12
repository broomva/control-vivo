import { defineState } from "eve/context";
import { crearEstadoInicial, type EstadoSesionAgente } from "./simulacion";

/** Estado durable por sesión administrado por el runtime de eve. */
export const estadoAgente = defineState<EstadoSesionAgente>(
  "control-vivo.estado-agente",
  crearEstadoInicial,
);
