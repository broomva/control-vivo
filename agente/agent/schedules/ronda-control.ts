import { defineSchedule } from "eve/schedules";

export default defineSchedule({
  cron: "*/10 * * * *",
  timezone: "America/Bogota",
  content: [
    "Ejecuta una ronda de control silenciosa de Control Vivo (sin enviar mensajes a personas):",
    "1. Llama a `leer_tablero` para revisar el total comprometido, rubros congelados o con saldo sin respaldo, y alertas abiertas.",
    "2. Llama a `leer_alertas` con `{ ultimosMinutos: 10, estado: 'abierta' }` para revisar únicamente las alertas nuevas desde la ronda anterior.",
    "3. Evalúa si hubo cambios relevantes: al menos una alerta nueva en los últimos 10 minutos O al menos un rubro con `congelado: true` o `sinRespaldoCop` distinto de `'0'`.",
    "4. Si NO hubo alertas nuevas ni rubros congelados o sin respaldo, termina inmediatamente sin llamar a `simular_accion` ni a `confirmar_accion`.",
    "5. Si SÍ hubo cambios relevantes:",
    "   - Opcionalmente consulta `leer_pendientes` para contextualizar facturas en revisión o asignaciones abiertas.",
    "   - Ejecuta `simular_accion` con `actionId: 'agente.nota'` y payload `{ origen: 'ronda_programada', resumen: '<resumen breve en español con códigos de alerta y cifras exactas en COP>', alertasRevisadas: <entero>, referencia: '<ventana ISO UTC de la ronda>' }`.",
    "   - Solo si `listoParaConfirmar` es `true`, ejecuta `confirmar_accion` con exactamente el mismo `actionId` y `payload`, usando una `idempotencyKey` determinística del tipo `ronda-control-<YYYYMMDD-HHMM>`.",
  ].join("\n"),
});
