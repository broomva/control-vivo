-- Control Vivo: esquema base. Es el contrato entre carriles.
-- Todo monto es bigint en pesos enteros. Todo dato cuelga de un workspace.

create table if not exists workspaces (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  perfil text not null check (perfil in ('ungrd_fngrd', 'fondo_milagro', 'pnud_popp')),
  -- Total comprometido por todos los actores. Es la base de todos los topes.
  -- Toda acción que mueve dinero bloquea esta fila con FOR UPDATE.
  total_comprometido_cop bigint not null default 0 check (total_comprometido_cop >= 0),
  creado_en timestamptz not null default now()
);

-- Pieza 1: actores registrados y su presupuesto comprometido.
create table if not exists actores (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id),
  nombre text not null,
  tipo text not null check (tipo in ('publico', 'privado', 'ong', 'cooperante')),
  nit text not null,
  creado_en timestamptz not null default now(),
  unique (workspace_id, nit)
);

create table if not exists compromisos_presupuesto (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id),
  actor_id uuid not null references actores (id),
  monto_cop bigint not null check (monto_cop > 0),
  soporte text not null,
  estado text not null default 'vigente' check (estado in ('vigente', 'retirado')),
  creado_en timestamptz not null default now(),
  retirado_en timestamptz
);

-- Pieza 2: rubros y topes. El tope es un porcentaje en puntos básicos del
-- total comprometido; el valor en pesos se calcula, nunca se guarda.
create table if not exists rubros (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id),
  codigo text not null,
  nombre text not null,
  frente text not null,
  -- 1 es lo más urgente. Ordena la cascada de recorte y de reasignación.
  urgencia integer not null check (urgencia >= 1),
  es_reserva boolean not null default false,
  tope_bps integer not null check (tope_bps between 0 and 10000),
  -- Piso protegido: la cascada no baja el porcentaje del rubro por debajo de él.
  piso_bps integer not null default 0 check (piso_bps between 0 and 10000),
  apartada_cop bigint not null default 0 check (apartada_cop >= 0),
  contratada_cop bigint not null default 0 check (contratada_cop >= 0),
  pagada_cop bigint not null default 0 check (pagada_cop >= 0),
  unique (workspace_id, codigo)
);

create table if not exists cambios_tope (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id),
  rubro_id uuid not null references rubros (id),
  bps_antes integer not null,
  bps_despues integer not null,
  motivo text not null,
  usuario_id text not null,
  creado_en timestamptz not null default now()
);

-- Pieza 3: proveedores validados.
create table if not exists proveedores (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id),
  nit text not null,
  razon_social text not null,
  fecha_constitucion date not null,
  actividad_ciiu text not null,
  estado text not null check (estado in ('precalificado', 'nuevo_en_revision', 'rechazado')),
  -- Quien se inscribe tarde queda con un monto máximo menor.
  monto_maximo_cop bigint not null check (monto_maximo_cop >= 0),
  -- Resultado de la verificación simulada (RUES, antecedentes, beneficiarios).
  verificacion jsonb not null default '{}'::jsonb,
  inscrito_en timestamptz not null default now(),
  unique (workspace_id, nit)
);

-- Pieza 4: asignaciones con cupo.
create table if not exists asignaciones (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id),
  rubro_id uuid not null references rubros (id),
  actor_id uuid not null references actores (id),
  proveedor_id uuid not null references proveedores (id),
  concepto text not null,
  municipio text not null,
  cantidad numeric(18, 3),
  unidad text,
  precio_unitario_cop bigint check (precio_unitario_cop >= 0),
  monto_cop bigint not null check (monto_cop > 0),
  pagado_cop bigint not null default 0 check (pagado_cop >= 0 and pagado_cop <= monto_cop),
  estado text not null check (estado in ('apartada', 'contratada', 'pagada', 'anulada')),
  solicitada_por text not null,
  aprobada_por text,
  creado_en timestamptz not null default now()
);

-- Pieza 5: factura y recibido.
create table if not exists facturas (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id),
  asignacion_id uuid not null references asignaciones (id),
  nit_emisor text not null,
  numero text not null,
  tipo text not null default 'venta',
  cufe text not null,
  monto_cop bigint not null check (monto_cop > 0),
  fecha date not null,
  -- Resultado de la verificación simulada ante la DIAN por CUFE.
  verificacion_dian jsonb not null default '{}'::jsonb,
  estado text not null check (estado in ('registrada', 'en_revision', 'pagada', 'rechazada')),
  creado_en timestamptz not null default now(),
  -- La misma factura no entra dos veces: lo impide la base, no una consulta.
  unique (workspace_id, nit_emisor, numero, tipo)
);

create table if not exists recibidos (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id),
  asignacion_id uuid not null references asignaciones (id),
  cantidad_esperada numeric(18, 3) not null check (cantidad_esperada > 0),
  cantidad_recibida numeric(18, 3) not null check (cantidad_recibida >= 0),
  receptor text not null,
  canal text not null check (canal in ('web', 'whatsapp')),
  evidencia jsonb not null default '{}'::jsonb,
  creado_en timestamptz not null default now()
);

create table if not exists pagos (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id),
  factura_id uuid not null references facturas (id),
  asignacion_id uuid not null references asignaciones (id),
  monto_cop bigint not null check (monto_cop > 0),
  retenido_cop bigint not null default 0 check (retenido_cop >= 0),
  creado_en timestamptz not null default now()
);

-- Espina: un evento encadenado por cada acción confirmada o bloqueada.
-- Las filas nunca se actualizan ni se borran.
create table if not exists spine_events (
  seq bigserial primary key,
  id uuid not null unique default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id),
  action_id text not null,
  usuario_id text not null,
  rol text not null,
  decision text not null check (decision in ('permitido', 'revision', 'bloqueado')),
  payload jsonb not null,
  resultado jsonb not null,
  prev_hash text,
  hash text not null,
  creado_en timestamptz not null default now()
);

create index if not exists spine_events_workspace_seq on spine_events (workspace_id, seq);

-- Pieza 6: alertas del cuadre permanente.
create table if not exists alertas (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id),
  evento_id uuid references spine_events (id),
  nivel text not null check (nivel in ('bloqueo', 'revision', 'aviso')),
  codigo text not null,
  mensaje text not null,
  datos jsonb not null default '{}'::jsonb,
  estado text not null default 'abierta' check (estado in ('abierta', 'resuelta')),
  creado_en timestamptz not null default now()
);

create table if not exists idempotency_keys (
  workspace_id uuid not null references workspaces (id),
  key text not null,
  action_id text not null,
  resultado jsonb not null,
  creado_en timestamptz not null default now(),
  primary key (workspace_id, key)
);
