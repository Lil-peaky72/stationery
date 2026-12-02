-- Stationery inventory: products, price, and stock that comes only from recorded stock movements.
-- Run this file once in the Supabase SQL editor. It is safe to run again.
--
-- What it adds (nothing existing is changed):
--   * public.stationery_products          the products and their selling price
--   * public.stationery_stock_movements   append-only record of every stock change
--   * public.stationery_product_stock     read-only view: each product with its current quantity and status
--   * public.stationery_record_stock()    the ONLY way to add or remove stock
--
-- How stock works:
--   * There is no editable quantity column. A product's quantity is the sum of its movements.
--   * Movements cannot be edited or deleted through the API. A mistake is fixed by recording a correction.
--   * The function locks the product while it works, so two people recording at the same moment cannot take
--     the stock below zero. The check and the insert happen in one transaction.
--   * Orders do NOT change stock. The ordering workflow has no reliable product quantities.
--
-- Access: only active administrators (public.is_stationery_admin()). Anonymous users and customers get nothing.
--
-- Rollback (deletes all inventory data):
--   drop view if exists public.stationery_product_stock;
--   drop function if exists public.stationery_record_stock(uuid, text, integer, text);
--   drop table if exists public.stationery_stock_movements;
--   drop table if exists public.stationery_products;
--   drop function if exists public.stationery_touch_updated_at();

-- ---------------------------------------------------------------------------
-- Products
-- ---------------------------------------------------------------------------
create table if not exists public.stationery_products (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  sku             text,
  category        text,
  unit            text not null default 'piece',
  price           integer not null default 0,
  low_stock_level integer not null default 5,
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint stationery_products_name_check  check (char_length(btrim(name)) between 1 and 120),
  constraint stationery_products_sku_check   check (sku is null or char_length(sku) <= 40),
  constraint stationery_products_cat_check   check (category is null or char_length(category) <= 60),
  constraint stationery_products_unit_check  check (char_length(btrim(unit)) between 1 and 20),
  constraint stationery_products_price_check check (price >= 0 and price <= 100000000),
  constraint stationery_products_low_check   check (low_stock_level >= 0 and low_stock_level <= 1000000)
);

create unique index if not exists stationery_products_name_key
  on public.stationery_products (lower(btrim(name)));
create unique index if not exists stationery_products_sku_key
  on public.stationery_products (lower(btrim(sku))) where sku is not null and btrim(sku) <> '';

create or replace function public.stationery_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

drop trigger if exists stationery_products_touch on public.stationery_products;
create trigger stationery_products_touch
  before update on public.stationery_products
  for each row execute function public.stationery_touch_updated_at();

-- ---------------------------------------------------------------------------
-- Stock movements (append only)
--   opening, restock, return_in  add stock      (quantity_change > 0)
--   sale, damaged, lost          remove stock   (quantity_change < 0)
--   correction                   either way     (stock count fixes)
-- ---------------------------------------------------------------------------
create table if not exists public.stationery_stock_movements (
  id              bigint generated always as identity primary key,
  product_id      uuid not null references public.stationery_products(id) on delete restrict,
  quantity_change integer not null,
  kind            text not null,
  note            text,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  constraint stationery_stock_kind_check check (kind in ('opening', 'restock', 'return_in', 'sale', 'damaged', 'lost', 'correction')),
  constraint stationery_stock_sign_check check (
       (kind in ('opening', 'restock', 'return_in') and quantity_change > 0)
    or (kind in ('sale', 'damaged', 'lost') and quantity_change < 0)
    or (kind = 'correction' and quantity_change <> 0)
  ),
  constraint stationery_stock_size_check check (quantity_change between -1000000 and 1000000),
  constraint stationery_stock_note_check check (note is null or char_length(note) <= 300)
);

create index if not exists stationery_stock_movements_product_idx on public.stationery_stock_movements (product_id, created_at);
create index if not exists stationery_stock_movements_created_idx on public.stationery_stock_movements (created_at);

-- ---------------------------------------------------------------------------
-- Row level security and privileges
-- ---------------------------------------------------------------------------
alter table public.stationery_products enable row level security;
alter table public.stationery_stock_movements enable row level security;

drop policy if exists "Admins can read products" on public.stationery_products;
create policy "Admins can read products" on public.stationery_products
  for select to authenticated using ((select public.is_stationery_admin()));
drop policy if exists "Admins can add products" on public.stationery_products;
create policy "Admins can add products" on public.stationery_products
  for insert to authenticated with check ((select public.is_stationery_admin()));
drop policy if exists "Admins can edit products" on public.stationery_products;
create policy "Admins can edit products" on public.stationery_products
  for update to authenticated using ((select public.is_stationery_admin())) with check ((select public.is_stationery_admin()));

drop policy if exists "Admins can read stock movements" on public.stationery_stock_movements;
create policy "Admins can read stock movements" on public.stationery_stock_movements
  for select to authenticated using ((select public.is_stationery_admin()));

-- Products are never deleted (their history must stay readable); an unused product is marked inactive instead.
-- Movements can only be read. They are written by stationery_record_stock() alone.
revoke all on table public.stationery_products from public, anon, authenticated;
grant select, insert, update on table public.stationery_products to authenticated;
revoke all on table public.stationery_stock_movements from public, anon, authenticated;
grant select on table public.stationery_stock_movements to authenticated;

-- ---------------------------------------------------------------------------
-- The only way to change stock
--   p_change is signed: positive adds stock, negative removes it. The kind must match (see the table check).
--   Returns the quantity before and after.
-- ---------------------------------------------------------------------------
create or replace function public.stationery_record_stock(
  p_product_id uuid,
  p_kind text,
  p_change integer,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active boolean;
  v_before integer;
  v_after integer;
  v_id bigint;
begin
  if not public.is_stationery_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_change is null or p_change = 0 then
    raise exception 'The quantity must not be zero' using errcode = '22023';
  end if;

  -- Lock the product so that simultaneous changes to the same product happen one after the other.
  select p.active into v_active from public.stationery_products p where p.id = p_product_id for update;
  if not found then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;
  if not v_active then
    raise exception 'This product is inactive. Make it active before recording stock.' using errcode = '22023';
  end if;

  select coalesce(sum(m.quantity_change), 0)::integer into v_before
  from public.stationery_stock_movements m where m.product_id = p_product_id;

  v_after := v_before + p_change;
  if v_after < 0 then
    raise exception 'Not enough stock: % in stock, cannot remove %', v_before, -p_change using errcode = '23514';
  end if;

  insert into public.stationery_stock_movements (product_id, quantity_change, kind, note, created_by)
  values (p_product_id, p_change, p_kind, nullif(btrim(p_note), ''), auth.uid())
  returning id into v_id;

  return jsonb_build_object('movement_id', v_id, 'product_id', p_product_id, 'quantity_before', v_before, 'quantity_after', v_after);
end
$$;

revoke all on function public.stationery_record_stock(uuid, text, integer, text) from public, anon;
grant execute on function public.stationery_record_stock(uuid, text, integer, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Products with their current quantity. security_invoker makes the view obey the policies above,
-- so only administrators see any rows.
--   stock_status: out  = nothing left
--                 low  = at or below the product's low stock level (a level of 0 switches the warning off)
--                 ok   = otherwise
-- ---------------------------------------------------------------------------
create or replace view public.stationery_product_stock
with (security_invoker = true) as
select p.id,
       p.name,
       p.sku,
       p.category,
       p.unit,
       p.price,
       p.low_stock_level,
       p.active,
       p.created_at,
       p.updated_at,
       coalesce(s.quantity, 0)::integer as quantity,
       s.last_movement_at,
       case
         when coalesce(s.quantity, 0) <= 0 then 'out'
         when coalesce(s.quantity, 0) <= p.low_stock_level then 'low'
         else 'ok'
       end as stock_status
from public.stationery_products p
left join (
  select m.product_id, sum(m.quantity_change) as quantity, max(m.created_at) as last_movement_at
  from public.stationery_stock_movements m
  group by m.product_id
) s on s.product_id = p.id;

revoke all on table public.stationery_product_stock from public, anon, authenticated;
grant select on table public.stationery_product_stock to authenticated;
