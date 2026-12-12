import { defineAgent } from "eve";
import { anthropic } from "eve/models/anthropic";

const modelo =
  process.env.CONTROL_VIVO_AGENTE_MODELO?.trim() || "claude-sonnet-5-5";

export default defineAgent({
  defaultTools: false,
  model: anthropic(modelo),
});
