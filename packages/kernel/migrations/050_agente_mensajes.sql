-- Estado durable y máquina de estados por mensaje de canales externos (WhatsApp).
-- Un registro por (workspace_id, canal, id_proveedor) sostiene deduplicación,
-- cuota por ventana deslizante, aviso único de límite por ventana, reclamo con
-- arrendamiento (`en_proceso`), recuperación tras caída de worker y estados
-- terminales inmutables (`respondido`, `rechazado_limite`, `fallido`) por
-- compare-and-set en SQL. Nunca almacena texto libre ni teléfonos crudos.

create table if not exists agente_mensajes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id),
  canal text not null check (canal in ('whatsapp')),
  id_proveedor text not null,
  destinatario_hash text not null check (destinatario_hash ~ '^[0-9a-f]{64}$'),
  rol text not null check (rol in ('publico', 'coordinador', 'ordenador', 'aprobador', 'receptor', 'auditor')),
  estado text not null check (estado in ('recibido', 'en_proceso', 'respondido', 'rechazado_limite', 'fallido')),
  intencion text not null check (intencion in ('consulta_publica', 'consulta_mesa', 'limite_tasa', 'mensaje_antiguo', 'sin_respuesta', 'error_entrega')),
  longitud_entrada integer not null default 0 check (longitud_entrada >= 0),
  longitud_salida integer check (longitud_salida is null or longitud_salida >= 0),
  hash_respuesta text check (hash_respuesta is null or hash_respuesta ~ '^[0-9a-f]{64}$'),
  enlaces jsonb not null default '[]'::jsonb,
  id_salida_proveedor text,
  reclamado_por text,
  arrendamiento_hasta timestamptz,
  intentos integer not null default 0 check (intentos >= 0),
  aviso_limite_enviado boolean not null default false,
  marca_proveedor_en timestamptz not null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (workspace_id, canal, id_proveedor)
);

create index if not exists idx_agente_mensajes_ventana
  on agente_mensajes (workspace_id, canal, destinatario_hash, creado_en desc);

create index if not exists idx_agente_mensajes_proveedor_ts
  on agente_mensajes (workspace_id, canal, destinatario_hash, marca_proveedor_en desc);
