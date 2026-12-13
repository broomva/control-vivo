-- Cobertura de la reproducción de contratos reales (carril L13).
--
-- `db:reproducir` pasa cada contrato de SECOP II por el ejecutor del kernel.
-- Esta tabla guarda, por contrato, qué decidió el motor o por qué no lo pudo
-- evaluar ("no evaluado"). No mueve dinero y no reemplaza la espina: es el
-- registro de cobertura que la Mesa puede leer para no ocultar lo que el
-- motor no evaluó. Las facturas y los pagos son los conteos de SECOP II
-- (`facturas.json`, `pagos.json`): SECOP no publica CUFE ni número de
-- factura, así que no pasan por `factura.registrar`.

create table if not exists reproduccion_contratos (
  workspace_id uuid not null references workspaces (id),
  contrato_id text not null,
  rubro text not null,
  decision text not null
    check (decision in ('permitido', 'revision', 'bloqueado', 'no_evaluado')),
  motivo text
    check (motivo is null or motivo in
      ('PERSONA_NATURAL', 'SIN_MAPEO', 'REGISTRO_INCOMPLETO', 'MONTO_CERO')),
  alertas text[] not null default '{}',
  valor_cop bigint not null check (valor_cop >= 0),
  facturas_n integer not null default 0 check (facturas_n >= 0),
  facturas_cop bigint not null default 0 check (facturas_cop >= 0),
  pagos_n integer not null default 0 check (pagos_n >= 0),
  pagos_cop bigint not null default 0 check (pagos_cop >= 0),
  creado_en timestamptz not null default now(),
  primary key (workspace_id, contrato_id),
  check ((decision = 'no_evaluado') = (motivo is not null))
);

create index if not exists reproduccion_contratos_decision_idx
  on reproduccion_contratos (workspace_id, decision);
