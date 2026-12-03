-- Stationery customer order-update notifications (Firebase Cloud Messaging).
-- Run once in the Supabase SQL Editor AFTER supabase/stationery-push-notifications.sql. Safe to run again.
-- It adds two private tables only. orders, pricing, printing, storage, auth and the document cleanup are not touched.
--
--   stationery_customer_push      which browsers want updates about which order (by order reference)
--   stationery_push_status_sent   one row per announced status change, so a retry never notifies twice
--
-- Customers have no accounts, so a browser is linked to ONE order, proven by the reference plus the phone number
-- used on that order. Nobody can read or write these tables from the website; only the Edge Functions (service role).
--
-- Rollback:  drop table if exists public.stationery_customer_push, public.stationery_push_status_sent;

create table if not exists public.stationery_customer_push (
  id uuid primary key default gen_random_uuid(),
  reference text not null,
  token text not null,
  user_agent text,
  active boolean not null default true,
  last_error text,
  deactivated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stationery_customer_push_ref_check check (char_length(reference) between 3 and 40),
  constraint stationery_customer_push_unique unique (reference, token)
);
create index if not exists stationery_customer_push_ref_idx on public.stationery_customer_push (reference) where active;

create table if not exists public.stationery_push_status_sent (
  event_key text primary key,
  created_at timestamptz not null default now()
);

alter table public.stationery_customer_push enable row level security;
alter table public.stationery_push_status_sent enable row level security;
revoke all on table public.stationery_customer_push from public, anon, authenticated;
revoke all on table public.stationery_push_status_sent from public, anon, authenticated;
grant all on table public.stationery_customer_push to service_role;
grant all on table public.stationery_push_status_sent to service_role;
