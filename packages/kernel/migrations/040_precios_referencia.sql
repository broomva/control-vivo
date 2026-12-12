-- Precios de referencia (carril L4). Datos de referencia sin workspace: una
-- banda por ítem y unidad, calculada en ClickHouse a partir de compras
-- públicas reales y copiada aquí. El control de sobrecosto lee solo esta
-- tabla, dentro de la transacción de la acción; si ClickHouse o datos.gov.co
-- no responden, siguen valiendo las últimas bandas cargadas.

create table if not exists precios_referencia (
  item_clave text not null,
  nombre text not null,
  unidad text not null,
  -- Filas de la fuente que quedaron en la banda tras descartar atípicos.
  n integer not null check (n >= 0),
  -- Filas descartadas por la regla de atípicos.
  descartadas integer not null default 0 check (descartadas >= 0),
  p25_cop bigint not null check (p25_cop >= 0),
  mediana_cop bigint not null,
  p75_cop bigint not null,
  fuente_dataset text not null,
  fuente_nombre text not null,
  desde date not null,
  hasta date not null,
  cargado_en timestamptz not null default now(),
  primary key (item_clave, unidad),
  check (p25_cop <= mediana_cop and mediana_cop <= p75_cop),
  check (desde <= hasta)
);
