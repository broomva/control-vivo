-- Las mayúsculas y minúsculas representan el mismo CUFE hexadecimal.
create unique index facturas_workspace_cufe on facturas (workspace_id, lower(cufe));
