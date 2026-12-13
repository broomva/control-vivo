-- Registro explícito del desenlace de una alerta resuelta en la Mesa
-- (confirmada o descartada). Las filas resueltas antes de esta migración
-- conservan resolucion = null y sus desenlaces también se pueden inferir
-- desde las acciones de la Mesa registradas en spine_events.
alter table alertas
  add column if not exists resolucion text
    check (resolucion is null or resolucion in ('confirmada', 'descartada')),
  add column if not exists resuelta_en timestamptz,
  add column if not exists resuelta_por text;

create index if not exists alertas_workspace_estado_codigo_idx
  on alertas (workspace_id, estado, codigo);
