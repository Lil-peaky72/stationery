-- Fixes "orders are submitted but the admin page does not show them".
-- Safe to run more than once. Run it in the stationery Supabase project.
-- The admin account (derickmwesiga44@gmail.com) must exist under Authentication > Users.

create table if not exists public.stationery_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.stationery_admins enable row level security;

create or replace function public.is_stationery_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.stationery_admins a
                where a.user_id = (select auth.uid()) and a.active = true);
$$;
revoke all on function public.is_stationery_admin() from public;
grant execute on function public.is_stationery_admin() to authenticated;

drop policy if exists "Admins can read own admin record" on public.stationery_admins;
create policy "Admins can read own admin record" on public.stationery_admins
  for select to authenticated using (user_id = (select auth.uid()));

-- Admins can read and update orders.
grant select on public.orders to authenticated;
grant update (status) on public.orders to authenticated;
alter table public.orders enable row level security;

drop policy if exists "Stationery admins can read orders" on public.orders;
create policy "Stationery admins can read orders" on public.orders
  for select to authenticated using ((select public.is_stationery_admin()));

drop policy if exists "Stationery admins can update orders" on public.orders;
create policy "Stationery admins can update orders" on public.orders
  for update to authenticated
  using ((select public.is_stationery_admin()))
  with check ((select public.is_stationery_admin()));

-- Make the admin account an admin again.
do $$
declare admin_id uuid;
begin
  select id into admin_id from auth.users where lower(email) = lower('derickmwesiga44@gmail.com');
  if admin_id is null then
    raise exception 'No user with email derickmwesiga44@gmail.com. Create it under Authentication > Users first, then run this again.';
  end if;
  insert into public.stationery_admins (user_id, active) values (admin_id, true)
  on conflict (user_id) do update set active = true;
end $$;

-- Check: shows how many orders exist and the active admins.
select (select count(*) from public.orders) as orders_in_database,
       (select count(*) from public.stationery_admins where active) as active_admins;
