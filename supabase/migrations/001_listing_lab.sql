-- AI Listing Generator lab — run in Supabase SQL editor or via CLI

create table if not exists listing_sessions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table if not exists listing_runs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references listing_sessions(id) on delete cascade,
  image_url text not null,
  uploadthing_key text,
  ai_provider text not null,
  ai_model text,
  listing_json jsonb not null,
  edited_json jsonb,
  created_at timestamptz not null default now()
);

create index if not exists listing_runs_session_id_idx on listing_runs(session_id);

create table if not exists credit_balances (
  session_id uuid primary key references listing_sessions(id) on delete cascade,
  balance int not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists stripe_webhook_events (
  id text primary key,
  processed_at timestamptz not null default now()
);

-- Server-only access via SUPABASE_SERVICE_ROLE_KEY in API routes
alter table listing_sessions disable row level security;
alter table listing_runs disable row level security;
alter table credit_balances disable row level security;
alter table stripe_webhook_events disable row level security;
