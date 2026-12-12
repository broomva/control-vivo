-- NFKD conserva exponentes y fracciones como dígitos antes de quitar tildes.
-- DIVIPOLA identifica el municipio. El nombre solo enlaza asignaciones sin código.
create or replace function clave_necesidad(valor text) returns text
language sql immutable strict parallel safe
return btrim(regexp_replace(
  lower(regexp_replace(normalize(
    regexp_replace(translate(valor, 'µμ', 'uu'), '([¼½¾⅐⅑⅒⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞↉])', ' \1', 'g'),
    NFKD
  ), U&'[\0300-\036F]', '', 'g')),
  '[^a-z0-9]+', ' ', 'g'
));

create table if not exists necesidades (
  workspace_id uuid not null references workspaces (id),
  id uuid primary key default gen_random_uuid(),
  municipio_codigo text not null check (municipio_codigo ~ '^[0-9]{5}$'),
  municipio text not null check (clave_necesidad(municipio) <> ''),
  concepto text not null check (clave_necesidad(concepto) <> ''),
  cantidad numeric(18, 3) not null check (cantidad > 0 and cantidad < 'Infinity'::numeric),
  unidad text not null check (clave_necesidad(unidad) <> ''),
  prioridad smallint not null check (prioridad >= 1),
  reportada_por text not null,
  estado text not null default 'vigente' check (estado in ('vigente', 'anulada')),
  creada_en timestamptz not null default now()
);

create unique index if not exists necesidades_identidad_vigente on necesidades (
  workspace_id, municipio_codigo, clave_necesidad(concepto), clave_necesidad(unidad)
) where estado = 'vigente';
