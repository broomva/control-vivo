-- Una sola clave para la identidad del reporte y el cruce con asignaciones.
-- Como normalizarDescripcion, ignora tildes, mayúsculas y separadores repetidos.
create or replace function clave_necesidad(valor text) returns text
language sql immutable strict parallel safe
return btrim(regexp_replace(
  lower(regexp_replace(normalize(valor, NFD), U&'[\0300-\036F]', '', 'g')),
  '[^a-z0-9]+', ' ', 'g'
));

create table if not exists necesidades (
  workspace_id uuid not null references workspaces (id),
  id uuid primary key default gen_random_uuid(),
  municipio text not null check (clave_necesidad(municipio) <> ''),
  concepto text not null check (clave_necesidad(concepto) <> ''),
  cantidad numeric(18, 3) not null check (cantidad > 0 and cantidad <> 'NaN'),
  unidad text not null check (clave_necesidad(unidad) <> ''),
  prioridad smallint not null check (prioridad >= 1),
  reportada_por text not null,
  estado text not null default 'vigente' check (estado in ('vigente', 'anulada')),
  creada_en timestamptz not null default now()
);

create unique index if not exists necesidades_identidad_vigente on necesidades (
  workspace_id, clave_necesidad(municipio), clave_necesidad(concepto), clave_necesidad(unidad)
) where estado = 'vigente';
