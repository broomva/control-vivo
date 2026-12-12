import { defineAgent } from "eve";
import { anthropic } from "eve/models/anthropic";
import { excedioUsoVentana, LIMITE_INACTIVIDAD_SESION_MS } from "./lib/limites";

const modelo =
  process.env.CONTROL_VIVO_AGENTE_MODELO?.trim() || "claude-sonnet-5-5";

export default defineAgent({
  defaultTools: false,
  model: anthropic(modelo),
  limits: {
    sessionTimeoutMs: LIMITE_INACTIVIDAD_SESION_MS,
    sessionUsage: excedioUsoVentana,
  },
});
