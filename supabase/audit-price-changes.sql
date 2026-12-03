-- Stationery price-change history. Run once in the Supabase SQL editor. Safe to run again.
-- Needs supabase/pricing-and-analytics.sql (price_list) to exist already.
--
-- Adds:
--   1. Table public.stationery_price_log: one row per price change (append only).
--   2. A trigger on public.price_list that writes a row when a price changes.
--
-- Does NOT change price_list, its policies, the pricing trigger on orders, or any existing row.
-- A logging problem can never block a price change (the trigger catches its own errors).
-- Counting starts when this file is run; earlier price changes are unknown.
-- Admins can read the log; nobody can insert, edit or delete rows through the API.
--
-- Rollback:
--   drop trigger if exists stationery_log_price_change on public.price_list;
--   drop function if exists public.stationery_log_price_change();
--   drop table if exists public.stationery_price_log;

create table if not exists public.stationery_price_log (
  id         bigint generated always as identity primary key,
  price_key  text not null,
  label      text,
  old_price  integer not null,
  new_price  integer not null,
  changed_by uuid,
  changed_at timestamptz not null default now()
);

create index if not exists stationery_price_log_changed_at_idx on public.stationery_price_log (changed_at);

alter table public.stationery_price_log enable row level security;

drop policy if exists "Admins can read price log" on public.stationery_price_log;
create policy "Admins can read price log"
  on public.stationery_price_log for select to authenticated
  using ((select public.is_stationery_admin()));

revoke all on table public.stationery_price_log from public, anon, authenticated;
grant select on table public.stationery_price_log to authenticated;

create or replace function public.stationery_log_price_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    insert into public.stationery_price_log (price_key, label, old_price, new_price, changed_by)
    values (new.key, new.label, old.price, new.price, auth.uid());
  exception when others then
    raise warning 'stationery_log_price_change: could not record change for %: %', new.key, sqlerrm;
  end;
  return null;
end
$$;

revoke all on function public.stationery_log_price_change() from public, anon, authenticated;

drop trigger if exists stationery_log_price_change on public.price_list;
create trigger stationery_log_price_change
  after update of price on public.price_list
  for each row
  when (old.price is distinct from new.price)
  execute function public.stationery_log_price_change();
