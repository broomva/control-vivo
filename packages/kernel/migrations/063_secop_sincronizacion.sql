-- Sincronización incremental del corte de SECOP II (contratos, facturas y pagos).
-- Guarda marcas de agua, recibos de cada corrida y la huella de cada fila de SECOP
-- para que las corridas repetidas sean idempotentes y un cambio real en SECOP
-- dispare un nuevo movimiento por el ejecutor del kernel.

create table if not exists secop_sincronizaciones (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id),
  origen text not null check (origen in ('cron', 'manual')),
  estado text not null check (estado in ('en_curso', 'completada', 'parcial', 'error')),
  iniciado_en timestamptz not null default now(),
  terminado_en timestamptz,
  marca_agua_anterior timestamptz,
  marca_agua_nueva timestamptz,
  marcas_agua jsonb not null default '{}'::jsonb,
  filas_vistas integer not null default 0 check (filas_vistas >= 0),
  filas_nuevas integer not null default 0 check (filas_nuevas >= 0),
  filas_cambiadas integer not null default 0 check (filas_cambiadas >= 0),
  alertas_producidas integer not null default 0 check (alertas_producidas >= 0),
  eventos_nuevos integer not null default 0 check (eventos_nuevos >= 0),
  tope_alcanzado boolean not null default false,
  detalle jsonb not null default '{}'::jsonb,
  error text
);

create index if not exists secop_sincronizaciones_ws_estado_idx
  on secop_sincronizaciones (workspace_id, estado, terminado_en desc);

create table if not exists secop_registros_estado (
  workspace_id uuid not null references workspaces (id),
  conjunto text not null check (conjunto in ('contratos', 'facturas', 'pagos')),
  secop_id text not null,
  contrato_id text not null,
  huella text not null,
  actualizado_secop_en timestamptz,
  metadatos jsonb not null default '{}'::jsonb,
  primera_vez_en timestamptz not null default now(),
  ultima_vez_en timestamptz not null default now(),
  primary key (workspace_id, conjunto, secop_id)
);

create index if not exists secop_registros_estado_ws_contrato_idx
  on secop_registros_estado (workspace_id, contrato_id);
