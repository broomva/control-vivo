-- Provision only after verifying both identities. Store a digest, never the bearer.
create table provider_read_grants (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  audience text not null check (length(audience) between 1 and 128),
  principal text not null check (length(principal) between 1 and 128),
  user_id text not null references auth_user(id) on delete cascade,
  workspace_id uuid not null references workspaces(id),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create table provider_read_audit (
  id uuid primary key default gen_random_uuid(),
  grant_id uuid,
  transport text not null check (transport in ('http','mcp','event')),
  outcome text not null check (outcome in ('allowed','denied','duplicate','gap','stale')),
  recorded_at timestamptz not null default clock_timestamp()
);
create table provider_event_receipts (
  grant_id uuid references provider_read_grants(id) on delete cascade,
  event_id uuid not null,
  position bigint not null check (position > 0),
  primary key (grant_id,event_id),
  unique (grant_id,position)
);
