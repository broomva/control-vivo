import { defineHook } from "eve/hooks";
import { estadoAgente } from "../lib/estado";
import { manejarInicioTurno, manejarSolicitudModelo } from "../lib/limites";
import { resolverAlcanceSesion } from "../lib/permisos-sesion";
import { entregarAlertaProactivaARonda } from "../lib/whatsapp";

/**
 * Guardas de costo, límites por canal y entrega proactiva:
 *
 * 1. `turn.started`: antes de cualquier llamada al modelo en una ronda
 *    programada, consulta Control Vivo por HTTP y retira la sesión con
 *    `ctx.end(...)` si no hubo cambios desde el cursor de la última nota
 *    (cero llamadas al modelo en rondas sin novedad).
 * 2. `model.requested`: aplica el tope máximo de pasos por turno según el
 *    alcance de sesión (`whatsapp_publico`: 3, `whatsapp_funcionario`: 6,
 *    programado: 6, interno: 10).
 * 3. `turn.settled`: cuando una ronda programada confirmó una `agente.nota`,
 *    dispara la entrega proactiva por WhatsApp a los funcionarios suscritos
 *    dentro de su ventana de 24h (máximo 1 mensaje por funcionario y ronda) y
 *    retira la sesión de ronda.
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
        alcance: resolverAlcanceSesion(ctx.session.auth.current),
        estado: estadoAgente.get(),
        actualizarEstado: (fn) => estadoAgente.update(fn),
        control: ctx,
      });
    },
    async "turn.settled"(_event, ctx) {
      if (ctx.session.schedule !== undefined) {
        const nota = estadoAgente.get().ultimaNotaConfirmadaEnRonda;
        if (nota) {
          await entregarAlertaProactivaARonda({
            claveOcurrencia: nota.claveOcurrencia,
            resumenCambio: nota.resumen,
            rutaMesa: "/mesa/alertas",
          });
        }
        ctx.end("Ronda programada completada.");
      }
    },
  },
});
