-- Stationery order push notifications (Firebase Cloud Messaging).
-- Run once in the Supabase SQL Editor. Safe to run again. It only touches the two
-- notification tables below; orders, pricing, printing, storage, auth and the
-- 48-hour document cleanup are not modified.

-- 1. Admin phones/browsers that receive alerts (FCM registration tokens) -------------------
create table if not exists public.stationery_push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text,
  user_agent text,
  active boolean not null default true,
  last_error text,
  deactivated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

-- Upgrade from the earlier installation-ID version of this table, if it was created.
alter table public.stationery_push_devices add column if not exists token text;
alter table public.stationery_push_devices add column if not exists active boolean not null default true;
alter table public.stationery_push_devices add column if not exists last_error text;
alter table public.stationery_push_devices add column if not exists deactivated_at timestamptz;
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'stationery_push_devices' and column_name = 'fid') then
    -- Installation IDs cannot receive FCM messages, so those rows are useless.
    delete from public.stationery_push_devices where token is null;
    alter table public.stationery_push_devices drop column fid;
  end if;
end $$;
delete from public.stationery_push_devices where token is null;
alter table public.stationery_push_devices alter column token set not null;
create unique index if not exists stationery_push_devices_token_key on public.stationery_push_devices (token);
create index if not exists stationery_push_devices_user_id_idx on public.stationery_push_devices (user_id);

-- 2. One row per order already announced, so retries never notify twice ----------------------
create table if not exists public.stationery_push_sent (
  reference text primary key,
  created_at timestamptz not null default now()
);

-- 3. Only trusted Edge Functions (service role) may read or write these tables ---------------
alter table public.stationery_push_devices enable row level security;
alter table public.stationery_push_sent enable row level security;
revoke all on table public.stationery_push_devices from public, anon, authenticated;
revoke all on table public.stationery_push_sent from public, anon, authenticated;
grant all on table public.stationery_push_devices to service_role;
grant all on table public.stationery_push_sent to service_role;
