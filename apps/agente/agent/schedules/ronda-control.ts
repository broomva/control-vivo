import { defineSchedule } from "eve/schedules";

export default defineSchedule({
  cron: "*/10 * * * *",
  timezone: "America/Bogota",
  content:
    "La ronda silenciosa se ejecuta en turn.started. No envíe mensajes ni realice acciones adicionales.",
});
