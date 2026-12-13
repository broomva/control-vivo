alter table "auth_user" add column if not exists "phoneNumber" text;
alter table "auth_user" add column if not exists "phoneNumberVerified" boolean;
create unique index if not exists "auth_user_phoneNumber_uq"
  on "auth_user" ("phoneNumber") where "phoneNumber" is not null;
