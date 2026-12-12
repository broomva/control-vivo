create table verificaciones_externas (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id),
  nit text not null,
  fuente text not null check (fuente in ('rues','dian','procuraduria','contraloria','secop_sanciones')),
  -- Una consulta DIAN pertenece a un documento, no solo a su emisor.
  cufe text not null default '',
  solicitado_en timestamptz not null,
  origen text not null check (origen in ('croma','simulado')),
  estado text not null check (estado in ('encontrado','no_encontrado','no_disponible','simulado')),
  datos jsonb not null,
  -- Nulo cuando no hubo respuesta (p. ej., timeout).
  hash_respuesta text check (hash_respuesta ~ '^[0-9a-f]{64}$')
);
create index verificaciones_externas_cache on verificaciones_externas
  (workspace_id,nit,fuente,cufe,origen,solicitado_en desc);

-- Cada crédito solo vuelve a estar disponible 24 h después del intento.
create table cupos_croma (
  fuente text not null,
  numero smallint not null check (numero between 1 and 100),
  usado_en timestamptz,
  primary key (fuente,numero)
);
insert into cupos_croma (fuente,numero)
  select fuente,numero
    from unnest(array['rues','dian','procuraduria','secop_sanciones']) as fuente
   cross join generate_series(1,100) as numero;
