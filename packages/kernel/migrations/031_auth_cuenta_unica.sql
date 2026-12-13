-- Una sola cuenta por identidad de proveedor. Dos primeros ingresos
-- simultáneos del mismo rol de demostración no pueden crear dos credenciales:
-- el segundo choca aquí y lib/demo.ts reutiliza la que quedó.
create unique index if not exists "auth_account_provider_account_uq"
  on "auth_account" ("providerId", "accountId");
