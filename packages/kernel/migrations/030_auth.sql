-- Acceso con Better Auth (carril L3). Tablas generadas con getMigrations de
-- better-auth 1.7 para la configuración de lib/auth.ts, más rol y workspace.
-- No toca el dinero: ninguna tabla del kernel depende de estas.

create table if not exists "auth_user" (
  "id" text not null primary key,
  "name" text not null,
  "email" text not null unique,
  "emailVerified" boolean not null,
  "image" text,
  "createdAt" timestamptz default current_timestamp not null,
  "updatedAt" timestamptz default current_timestamp not null,
  "rol" text not null check ("rol" in ('coordinador', 'ordenador', 'aprobador', 'receptor', 'auditor', 'service_agent')),
  "workspaceId" text not null
);

create table if not exists "auth_session" (
  "id" text not null primary key,
  "expiresAt" timestamptz not null,
  "token" text not null unique,
  "createdAt" timestamptz default current_timestamp not null,
  "updatedAt" timestamptz not null,
  "ipAddress" text,
  "userAgent" text,
  "userId" text not null references "auth_user" ("id") on delete cascade
);

create table if not exists "auth_account" (
  "id" text not null primary key,
  "accountId" text not null,
  "providerId" text not null,
  "userId" text not null references "auth_user" ("id") on delete cascade,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope" text,
  "password" text,
  "createdAt" timestamptz default current_timestamp not null,
  "updatedAt" timestamptz not null
);

create table if not exists "auth_verification" (
  "id" text not null primary key,
  "identifier" text not null,
  "value" text not null,
  "expiresAt" timestamptz not null,
  "createdAt" timestamptz default current_timestamp not null,
  "updatedAt" timestamptz default current_timestamp not null
);

create index if not exists "auth_session_userId_idx" on "auth_session" ("userId");
create index if not exists "auth_account_userId_idx" on "auth_account" ("userId");
create index if not exists "auth_verification_identifier_idx" on "auth_verification" ("identifier");

-- Un usuario de demostración por rol, en el espacio de demostración.
-- Personas ficticias. La credencial no se guarda aquí: /entrar la crea al
-- primer ingreso, derivada de BETTER_AUTH_SECRET (lib/demo.ts).
insert into "auth_user" ("id", "name", "email", "emailVerified", "rol", "workspaceId") values
  ('demo-coordinador', 'Lucía Arango (coordinadora, demo)', 'coordinador@demo.control-vivo.example', true, 'coordinador', '11111111-1111-4111-8111-111111111111'),
  ('demo-ordenador', 'Andrés Quintero (ordenador del gasto, demo)', 'ordenador@demo.control-vivo.example', true, 'ordenador', '11111111-1111-4111-8111-111111111111'),
  ('demo-aprobador', 'Marta Celis (aprobadora, demo)', 'aprobador@demo.control-vivo.example', true, 'aprobador', '11111111-1111-4111-8111-111111111111'),
  ('demo-receptor', 'Jhon Mosquera (receptor en terreno, demo)', 'receptor@demo.control-vivo.example', true, 'receptor', '11111111-1111-4111-8111-111111111111'),
  ('demo-auditor', 'Sara Benítez (auditora, demo)', 'auditor@demo.control-vivo.example', true, 'auditor', '11111111-1111-4111-8111-111111111111'),
  ('demo-service_agent', 'Agente de servicio (demo)', 'service_agent@demo.control-vivo.example', true, 'service_agent', '11111111-1111-4111-8111-111111111111')
on conflict ("id") do nothing;
