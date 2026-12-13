-- Extiende agente_mensajes con máquina de estados CAS (`en_proceso`, `enviando`),
-- arrendamiento por worker, registro previo de intención de envío (`envio_iniciado_en`),
-- hash SHA-256 de respuesta y cierre de mensajes expirados como fallidos.
-- Idempotente tanto sobre bases nuevas (050 -> 051) como en re-ejecución.

alter table agente_mensajes
  add column if not exists hash_respuesta text,
  add column if not exists reclamado_por text,
  add column if not exists arrendamiento_hasta timestamptz,
  add column if not exists intentos integer not null default 0,
  add column if not exists envio_iniciado_en timestamptz;

alter table agente_mensajes
  drop constraint if exists agente_mensajes_estado_check,
  drop constraint if exists agente_mensajes_intencion_check,
  drop constraint if exists agente_mensajes_hash_respuesta_check,
  drop constraint if exists agente_mensajes_intentos_check;

alter table agente_mensajes
  add constraint agente_mensajes_estado_check
    check (estado in ('recibido', 'en_proceso', 'enviando', 'respondido', 'rechazado_limite', 'fallido')),
  add constraint agente_mensajes_intencion_check
    check (intencion in ('consulta_publica', 'consulta_mesa', 'limite_tasa', 'mensaje_antiguo', 'arrendamiento_expirado', 'sin_respuesta', 'error_entrega')),
  add constraint agente_mensajes_hash_respuesta_check
    check (hash_respuesta is null or hash_respuesta ~ '^[0-9a-f]{64}$'),
  add constraint agente_mensajes_intentos_check
    check (intentos >= 0);

create index if not exists idx_agente_mensajes_arrendamiento
  on agente_mensajes (workspace_id, canal, estado, arrendamiento_hasta)
  where estado in ('en_proceso', 'enviando');
