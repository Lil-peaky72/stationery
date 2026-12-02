-- Stationery print status history: records every change of an order's status so that print attempts,
-- failures, retries and reprints can be counted. Run this file once in the Supabase SQL editor, AFTER
-- supabase/management-reporting.sql. It is safe to run again.
--
-- What it adds:
--   1. Table public.stationery_order_status_log, one row per status change (append only).
--   2. A trigger on public.orders that writes one row whenever the status changes.
--   3. The read-only function public.mgmt_print_history(from, to) used by the Management > Printing tab.
--
-- What it does NOT do:
--   * It does not change any existing column, trigger, policy, function, bucket or row of orders.
--   * It does not touch the print agent or the printing code.
--   * It cannot block an order update: if writing the log row ever fails, the order update still succeeds
--     and a warning is written to the database log.
--   * It does not invent history. Counting starts from the moment this file is run; earlier retries are unknown.
--
-- Safety of the log: admins can read it; nobody can insert, change or delete rows through the API.
-- Only the trigger writes to it.
--
-- Rollback (removes the log and everything recorded in it):
--   drop trigger if exists stationery_log_status_change on public.orders;
--   drop function if exists public.mgmt_print_history(timestamptz, timestamptz);
--   drop function if exists public.stationery_log_status_change();
--   drop table if exists public.stationery_order_status_log;

create table if not exists public.stationery_order_status_log (
  id          bigint generated always as identity primary key,
  order_id    uuid not null references public.orders(id) on delete cascade,
  from_status text,
  to_status   text not null,
  changed_by  uuid,
  changed_at  timestamptz not null default now()
);

create index if not exists stationery_order_status_log_changed_at_idx on public.stationery_order_status_log (changed_at);
create index if not exists stationery_order_status_log_order_idx on public.stationery_order_status_log (order_id, changed_at);

alter table public.stationery_order_status_log enable row level security;

drop policy if exists "Admins can read status log" on public.stationery_order_status_log;
create policy "Admins can read status log"
  on public.stationery_order_status_log for select to authenticated
  using ((select public.is_stationery_admin()));

-- No insert, update or delete policy exists, and the privileges are removed as well.
revoke all on table public.stationery_order_status_log from public, anon, authenticated;
grant select on table public.stationery_order_status_log to authenticated;

-- ---------------------------------------------------------------------------
-- Trigger function. SECURITY DEFINER so it can write although nobody else can.
-- The inner block makes sure a logging problem never stops the status change itself.
-- ---------------------------------------------------------------------------
create or replace function public.stationery_log_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    insert into public.stationery_order_status_log (order_id, from_status, to_status, changed_by)
    values (new.id, old.status, new.status, auth.uid());
  exception when others then
    raise warning 'stationery_log_status_change: could not record status change for order %: %', new.id, sqlerrm;
  end;
  return null;
end
$$;

revoke all on function public.stationery_log_status_change() from public, anon, authenticated;

drop trigger if exists stationery_log_status_change on public.orders;
create trigger stationery_log_status_change
  after update of status on public.orders
  for each row
  when (old.status is distinct from new.status)
  execute function public.stationery_log_status_change();

-- ---------------------------------------------------------------------------
-- Read-only summary for the Management dashboard, for status changes inside [p_from, p_to).
--   print_attempts        = times an order was sent to print (status became Printing)
--   attempts_succeeded    = Printing -> Printed
--   failed_attempts       = Printing -> Failed
--   retries_after_failure = Failed -> Printing
--   reprints              = Printed, Ready for collection or Completed -> Printing
-- Jobs printed by hand (a Word file set straight to Printed) never pass through Printing, so they are
-- not print attempts.
-- ---------------------------------------------------------------------------
create or replace function public.mgmt_print_history(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_stationery_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_to <= p_from then
    raise exception 'Invalid date range' using errcode = '22023';
  end if;

  with ev as (
    select l.order_id,
           l.changed_at,
           public.mgmt_status_group(l.from_status) as from_grp,
           public.mgmt_status_group(l.to_status) as to_grp
    from public.stationery_order_status_log l
    where l.changed_at >= p_from
      and l.changed_at <  p_to
  )
  select jsonb_build_object(
    'tracking_since',            (select min(changed_at) from public.stationery_order_status_log),
    'status_changes',            count(*),
    'print_attempts',            count(*) filter (where to_grp = 'printing'),
    'attempts_succeeded',        count(*) filter (where from_grp = 'printing' and to_grp = 'printed'),
    'failed_attempts',           count(*) filter (where from_grp = 'printing' and to_grp = 'failed'),
    'retries_after_failure',     count(*) filter (where from_grp = 'failed' and to_grp = 'printing'),
    'reprints',                  count(*) filter (where from_grp in ('printed', 'ready', 'completed') and to_grp = 'printing'),
    'jobs_failed_at_least_once', count(distinct order_id) filter (where from_grp = 'printing' and to_grp = 'failed'),
    'failed_then_printed', (
      select count(distinct f.order_id)
      from ev f
      join public.orders o on o.id = f.order_id
      where f.from_grp = 'printing'
        and f.to_grp = 'failed'
        and public.mgmt_status_group(o.status) in ('printed', 'ready', 'completed')
    )
  )
  into result
  from ev;

  return result;
end
$$;

revoke all on function public.mgmt_print_history(timestamptz, timestamptz) from public, anon;
grant execute on function public.mgmt_print_history(timestamptz, timestamptz) to authenticated;
