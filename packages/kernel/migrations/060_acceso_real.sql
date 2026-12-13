-- Acceso real a la Mesa (carril L13).
--
-- 1. `ciudadano`: la cuenta que nace de WhatsApp o de Google. Ve las vistas
--    públicas y no tiene rol en la Mesa. Ningún camino de registro le da otro
--    rol: un rol de la Mesa lo pone el aprovisionamiento (db:cuentas), la lista
--    de funcionarios de WhatsApp o, más adelante, un coordinador.
-- 2. Columnas del complemento de teléfono de Better Auth (número en E.164).
-- 3. Tabla del límite de intentos de Better Auth, para que valga entre las
--    instancias sin estado del despliegue.

alter table "auth_user" drop constraint if exists "auth_user_rol_check";
alter table "auth_user"
  add constraint "auth_user_rol_check"
  check ("rol" in ('coordinador', 'ordenador', 'aprobador', 'receptor', 'auditor', 'service_agent', 'ciudadano'));

alter table "auth_user" add column if not exists "phoneNumber" text;
alter table "auth_user" add column if not exists "phoneNumberVerified" boolean;
create unique index if not exists "auth_user_phoneNumber_uq"
  on "auth_user" ("phoneNumber") where "phoneNumber" is not null;

create table if not exists "auth_rate_limit" (
  "id" text not null primary key,
  "key" text not null unique,
  "count" integer not null,
  "lastRequest" bigint not null
);
