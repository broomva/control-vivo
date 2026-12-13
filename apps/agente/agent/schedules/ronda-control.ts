import { CRON_RONDA_AGENTE } from "@control-vivo/ontology";
import { defineSchedule } from "eve/schedules";

export default defineSchedule({
  cron: CRON_RONDA_AGENTE,
  timezone: "America/Bogota",
  content: [
    "Ejecuta una ronda de control silenciosa de Control Vivo (sin enviar mensajes a personas):",
    "1. Llama a `leer_tablero` para cargar el estado vigente de los rubros y cupos.",
    "2. Llama a `leer_alertas` con `{ estado: 'abierta', incluirNotasAgente: false }` para consultar las alertas operativas abiertas, el cursor `ultimaNotaAgente` y el campo `evaluacionRonda`.",
    "3. Revisa `evaluacionRonda.cambioDetectado`: se calcula a partir del cursor de la última `agente.nota` (nunca del reloj local) e ignora alertas `AGENTE_NOTA` y rubros congelados sin cambios desde la ronda anterior.",
    "4. Si `evaluacionRonda.cambioDetectado` es `false`, termina inmediatamente sin llamar a `simular_accion` ni a `confirmar_accion`.",
    "5. Si `evaluacionRonda.cambioDetectado` es `true`:",
    "   - Opcionalmente consulta `leer_pendientes` para contextualizar facturas o asignaciones abiertas.",
    "   - Llama a `simular_accion` con `actionId: 'agente.nota'` y payload `{ resumen: '<resumen conciso en español (máximo 500 caracteres) con códigos de alerta y cifras exactas en COP>', referencias: ['<referencias operativas relevantes como alerta:<id> o rubro:<codigo>>'] }`. El código fija automáticamente el origen programado, el cursor y la huella de estado.",
    "   - Solo si `listoParaConfirmar` es `true`, llama una única vez a `confirmar_accion` con `actionId: 'agente.nota'`, `payload: <payloadEfectivo devuelto por simular_accion>` y `llaveConfirmacion: <llaveConfirmacion devuelta por simular_accion>`.",
  ].join("\n"),
});
