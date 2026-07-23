-- Interactive Forms platform — initial schema.
-- Clients (operational settings, admin-editable), submissions, secure view tokens.
-- All access is server-side via the service-role key; RLS enabled with no
-- permissive policies so anon/authenticated Postgrest access is denied by default.

create table clients (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,                -- matches platform/clients/<slug>/
  name text not null,
  notification_emails text[] not null default '{}',  -- who gets notified on submission
  attach_pdf boolean not null default true,          -- false = secure-link-only emails
  retention_days integer not null default 365,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table submissions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  form_id text not null,
  -- Answers as JSONB; values for schema fields marked sensitive are
  -- AES-256-GCM ciphertext strings (enc:v1:...), decrypted only server-side.
  answers jsonb not null,
  submitter_name text,          -- convenience denormalization for dashboard lists
  submitter_email text,
  pdf_path text,                -- path in the private submission-pdfs bucket
  created_at timestamptz not null default now()
);
create index submissions_client_created_idx on submissions (client_id, created_at desc);

create table submission_tokens (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references submissions(id) on delete cascade,
  token_hash text not null unique,          -- sha256 hex of the raw token; raw never stored
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index submission_tokens_hash_idx on submission_tokens (token_hash);

-- Deny-by-default: enable RLS with no policies (service-role key bypasses RLS).
alter table clients enable row level security;
alter table submissions enable row level security;
alter table submission_tokens enable row level security;

-- Seed client #1
insert into clients (slug, name, notification_emails)
values ('lost-pizza-co', 'Lost Pizza Co.', '{}');
