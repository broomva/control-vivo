import { CRON_RONDA_AGENTE } from "@control-vivo/ontology";
import { defineSchedule } from "eve/schedules";

export default defineSchedule({
  cron: CRON_RONDA_AGENTE,
  timezone: "America/Bogota",
  content:
    "La ronda silenciosa y los avisos proactivos habilitados se ejecutan en turn.started. No envíe mensajes ni realice acciones adicionales.",
});
