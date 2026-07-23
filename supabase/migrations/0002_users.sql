-- User→role/tenant mapping for platform auth.
-- Auth identities live in Supabase Auth (auth.users); this table assigns each
-- one a role and, for client users, their tenant. No public signup exists —
-- the operator provisions every account.

create table app_users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  role text not null check (role in ('operator', 'client_user')),
  client_id uuid references clients(id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  -- client users must belong to a client; operators must not
  constraint role_client check (
    (role = 'operator' and client_id is null) or
    (role = 'client_user' and client_id is not null)
  )
);

alter table app_users enable row level security;  -- deny-by-default (service role only)
