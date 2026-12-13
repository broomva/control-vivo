-- Facturas y pagos observados en SECOP II (sin CUFE ni número de factura).
-- Cada fila conserva su clave determinística marcada como sin_cufe y se evalúa
-- por el ejecutor sin inventar CUFEs ni alterar los cupos de asignaciones.

create unique index if not exists asignaciones_workspace_id_unique
  on asignaciones (workspace_id, id);

create table if not exists secop_facturas (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id),
  contrato_id text not null,
  asignacion_id uuid,
  clave_secop text not null,
  sin_cufe boolean not null default true check (sin_cufe = true),
  estado_secop text not null,
  pago_confirmado boolean,
  monto_cop bigint not null check (monto_cop >= 0),
  valor_contrato_cop bigint not null check (valor_contrato_cop >= 0),
  fecha_factura date,
  fecha_firma date not null,
  fecha_fin date,
  clase_numero integer,
  secuencia integer not null check (secuencia >= 1),
  verificacion jsonb not null default '{}'::jsonb,
  estado text not null check (estado in ('registrada', 'en_revision')),
  creado_en timestamptz not null default now(),
  unique (workspace_id, clave_secop),
  foreign key (workspace_id, asignacion_id)
    references asignaciones (workspace_id, id)
);

create index if not exists secop_facturas_workspace_contrato_idx
  on secop_facturas (workspace_id, contrato_id);

create table if not exists secop_pagos (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id),
  contrato_id text not null,
  asignacion_id uuid,
  clave_pago text not null,
  estado_secop text not null,
  monto_cop bigint not null check (monto_cop >= 0),
  fecha_real date,
  secuencia integer not null check (secuencia >= 1),
  estado text not null check (estado in ('registrado', 'en_revision')),
  creado_en timestamptz not null default now(),
  unique (workspace_id, clave_pago),
  foreign key (workspace_id, asignacion_id)
    references asignaciones (workspace_id, id)
);

create index if not exists secop_pagos_workspace_contrato_idx
  on secop_pagos (workspace_id, contrato_id);
