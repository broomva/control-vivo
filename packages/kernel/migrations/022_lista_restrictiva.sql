-- Control SIMULADO. Una inscripción bloqueada deja la evidencia en la espina.
alter table proveedores add column en_lista_restrictiva boolean
  generated always as (coalesce((verificacion ->> 'enListaRestrictiva')::boolean, false)) stored;
