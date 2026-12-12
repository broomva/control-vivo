-- Mismas reglas de verificaciones.ts para filas antiguas y escrituras directas.
-- Incluye los espacios Unicode que PostgreSQL no siempre clasifica como espacio.
create function espacios_factura(valor text) returns text
language sql immutable strict parallel safe
return btrim(regexp_replace(valor, U&'[[:space:]\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]+', ' ', 'g'));

-- RETURN resuelve la función del esquema al crearla, incluso para índices
-- que PostgreSQL construye con una ruta de búsqueda restringida.
create function numero_factura_normalizado(valor text) returns text
language sql immutable strict parallel safe
return regexp_replace(upper(translate(espacios_factura(valor), U&' -\2010\2011\2012\2013\2014\2015\2212', '')),
                      '(^|[^0-9])0+(?=[0-9])', '\1', 'g');

create function tipo_factura_normalizado(valor text) returns text
language sql immutable strict parallel safe
return lower(espacios_factura(valor));

alter table facturas add column numero_normalizado text
  generated always as (numero_factura_normalizado(numero)) stored;

create unique index facturas_identidad_normalizada on facturas (
  workspace_id, nit_emisor, numero_normalizado, tipo_factura_normalizado(tipo)
);
