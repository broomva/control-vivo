import { defineHook } from "eve/hooks";
import { estadoAgente } from "../lib/estado";
import { manejarInicioTurno, manejarSolicitudModelo } from "../lib/limites";

/**
 * Guardas de costo y ejecución aplicadas a nivel de runtime de `eve`:
 *
 * 1. `turn.started`: antes de cualquier llamada al modelo en una ronda
 *    programada, consulta Control Vivo por HTTP y retira la sesión con
 *    `ctx.end(...)` si no hubo cambios desde el cursor de la última nota
 *    (cero llamadas al modelo en rondas sin novedad).
 * 2. `model.requested`: aplica el tope máximo de pasos por turno antes de
 *    cada invocación al modelo, cancelando el turno con `ctx.cancel(...)` si
 *    se excede.
 * 3. `turn.settled`: retira de inmediato las sesiones de rondas programadas
 *    al terminar su turno único.
 */
export default defineHook({
  events: {
    async "turn.started"(_event, ctx) {
      await manejarInicioTurno({
        schedule: ctx.session.schedule,
        actualizarEstado: (fn) => estadoAgente.update(fn),
        control: ctx,
      });
    },
    "model.requested"(_event, ctx) {
      manejarSolicitudModelo({
        schedule: ctx.session.schedule,
        estado: estadoAgente.get(),
        actualizarEstado: (fn) => estadoAgente.update(fn),
        control: ctx,
      });
    },
    "turn.settled"(_event, ctx) {
      if (ctx.session.schedule !== undefined) {
        ctx.end("Ronda programada completada.");
      }
    },
  },
});
