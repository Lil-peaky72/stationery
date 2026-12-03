-- Stationery: shop catalogue controlled from the database, with prices checked by the database.
-- Run in the Supabase SQL editor AFTER supabase/inventory.sql and supabase/pricing-and-analytics.sql.
-- Safe to run more than once. It never deletes or resets rows and never changes an existing price.
--
-- What it does
--   1. Adds shop columns to the existing public.stationery_products table: image_url, detail, tag, icon,
--      sort_order and track_stock. (The same table is used by the Inventory tab, so there is one list of products.)
--   2. Adds the nine products that were hard-coded in the website, with their exact current prices and photos.
--      A product with the same name that already exists is left exactly as it is.
--   3. Lets visitors read ONLY the shop columns of ACTIVE products. SKU, stock levels and inactive products stay private.
--   4. Replaces the order pricing trigger so a "Stationery purchase" is priced by the database: it looks every
--      product up, rejects unknown or inactive products and bad quantities, and writes the real unit price,
--      line totals and order total. The total sent by the browser is ignored. Prices already stored on past
--      orders are never touched, so price changes only affect new orders.
--   5. Printing, photocopying, forms and binding keep using price_list exactly as before.
--
-- Rollback (leaves your data in place):
--   re-run supabase/pricing-and-analytics.sql to restore the previous order trigger, then
--   drop policy if exists "Visitors can read shop products" on public.stationery_products;
--   revoke select on public.stationery_products from anon;

do $$
begin
  if to_regclass('public.stationery_products') is null then
    raise exception 'Run supabase/inventory.sql first: public.stationery_products does not exist yet.';
  end if;
  if to_regclass('public.price_list') is null then
    raise exception 'Run supabase/pricing-and-analytics.sql first: public.price_list does not exist yet.';
  end if;
end
$$;

-- 1. Shop columns -------------------------------------------------------------------------
alter table public.stationery_products add column if not exists image_url  text;
alter table public.stationery_products add column if not exists detail     text;
alter table public.stationery_products add column if not exists tag        text;
alter table public.stationery_products add column if not exists icon       text;
alter table public.stationery_products add column if not exists sort_order integer not null default 0;
-- Shop items are not stock-counted until you switch this on, so they never show as "out of stock".
alter table public.stationery_products add column if not exists track_stock boolean not null default true;

alter table public.stationery_products drop constraint if exists stationery_products_image_check;
alter table public.stationery_products add constraint stationery_products_image_check
  check (image_url is null or (char_length(image_url) <= 600 and image_url ~ '^(https://|/)')) not valid;
alter table public.stationery_products drop constraint if exists stationery_products_detail_check;
alter table public.stationery_products add constraint stationery_products_detail_check
  check (detail is null or char_length(detail) <= 200) not valid;
alter table public.stationery_products drop constraint if exists stationery_products_tag_check;
alter table public.stationery_products add constraint stationery_products_tag_check
  check (tag is null or char_length(tag) <= 40) not valid;
alter table public.stationery_products drop constraint if exists stationery_products_icon_check;
alter table public.stationery_products add constraint stationery_products_icon_check
  check (icon is null or char_length(icon) <= 8) not valid;

-- 2. The current catalogue (prices and photos exactly as on the website today) ------------------
insert into public.stationery_products (name, sku, category, unit, price, low_stock_level, active, detail, image_url, tag, icon, sort_order, track_stock)
values
  ('Casio FX-991MS Scientific Calculator', 'SHOP-001', 'Study tools',  'piece', 18000, 0, true, 'Standard FX-991 model',            'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTVOcHccq1gXnHjFfrLZckvwLm_YMbXYBPydLlav1teRQ&s=10', 'Scientific calculator', null, 1, false),
  ('Casio FX-991ES Plus (Green Button)',  'SHOP-002', 'Study tools',  'piece', 25000, 0, true, 'FX-991ES Plus scientific calculator', 'https://mykariakoo.co.tz/cdn/shop/products/s-l640_1e68bccb-37eb-4226-a844-1398c380a584.jpg?v=1608823619', 'Green-button model', null, 2, false),
  ('Mini Exercise Book',                  'SHOP-003', 'Books',        'piece',  1000, 0, true, 'Pocket-size notebook',             'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ73fBr1gi_0JY3giqdbvu_ogtQdglLXdUz8HSEgo97NA&s', 'Mini book', null, 3, false),
  ('Exercise Book Q2',                    'SHOP-004', 'Books',        'piece',  2500, 0, true, '2-quire counter book',             'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSonv_soEsKFj2fE89iMhN9CWOlhSaBLW8jBXkas199TQ&s', '2 quire', null, 4, false),
  ('Exercise Book Q3',                    'SHOP-005', 'Books',        'piece',  3500, 0, true, '3-quire counter book',             'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ-QaWdhl8RrCV5KkMyGiCcebUkpDty7nRnIjpsgkniZA&s=10', '3 quire', null, 5, false),
  ('Exercise Book Q4',                    'SHOP-006', 'Books',        'piece',  4500, 0, true, '4-quire exercise book',            'https://masumin.co.tz/cdn/shop/products/fhdghfghf_1024x.png?v=1623158648', '4 quire', null, 6, false),
  ('Blue Ballpoint Pen',                  'SHOP-007', 'Writing',      'piece',   200, 0, true, 'Everyday blue-ink pen',            'https://satoytrade.co.za/20773-large_default/pen-ballpoint-blue-tip-10mm-1pc-every-deli.jpg', 'Everyday pen', null, 7, false),
  ('Premium Black Pen',                   'SHOP-008', 'Writing',      'piece',   500, 0, true, 'Black ballpoint pen',              'https://i3.momoshop.com.tw/1770798482/goodsimg/0009/682/104/9682104_O_m.webp', 'Premium pen', null, 8, false),
  ('Document File',                       'SHOP-009', 'Organisation', 'piece',  2500, 0, true, 'A4 · durable cover',               null, 'Stay organised', '📁', 9, false)
on conflict do nothing;  -- a product that already exists (same name or SKU) is left untouched

-- Fill in missing shop details on the seeded rows only. Prices, names and your own edits are never overwritten.
update public.stationery_products p set
  detail     = coalesce(p.detail, s.detail),
  image_url  = coalesce(p.image_url, s.image_url),
  tag        = coalesce(p.tag, s.tag),
  icon       = coalesce(p.icon, s.icon),
  sort_order = case when p.sort_order = 0 then s.sort_order else p.sort_order end
from (values
  ('SHOP-001', 'Standard FX-991 model', 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTVOcHccq1gXnHjFfrLZckvwLm_YMbXYBPydLlav1teRQ&s=10', 'Scientific calculator', null::text, 1),
  ('SHOP-002', 'FX-991ES Plus scientific calculator', 'https://mykariakoo.co.tz/cdn/shop/products/s-l640_1e68bccb-37eb-4226-a844-1398c380a584.jpg?v=1608823619', 'Green-button model', null, 2),
  ('SHOP-003', 'Pocket-size notebook', 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ73fBr1gi_0JY3giqdbvu_ogtQdglLXdUz8HSEgo97NA&s', 'Mini book', null, 3),
  ('SHOP-004', '2-quire counter book', 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSonv_soEsKFj2fE89iMhN9CWOlhSaBLW8jBXkas199TQ&s', '2 quire', null, 4),
  ('SHOP-005', '3-quire counter book', 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ-QaWdhl8RrCV5KkMyGiCcebUkpDty7nRnIjpsgkniZA&s=10', '3 quire', null, 5),
  ('SHOP-006', '4-quire exercise book', 'https://masumin.co.tz/cdn/shop/products/fhdghfghf_1024x.png?v=1623158648', '4 quire', null, 6),
  ('SHOP-007', 'Everyday blue-ink pen', 'https://satoytrade.co.za/20773-large_default/pen-ballpoint-blue-tip-10mm-1pc-every-deli.jpg', 'Everyday pen', null, 7),
  ('SHOP-008', 'Black ballpoint pen', 'https://i3.momoshop.com.tw/1770798482/goodsimg/0009/682/104/9682104_O_m.webp', 'Premium pen', null, 8),
  ('SHOP-009', 'A4 · durable cover', null, 'Stay organised', '📁', 9)
) as s(sku, detail, image_url, tag, icon, sort_order)
where lower(btrim(p.sku)) = lower(s.sku);

-- 3. What visitors may read ----------------------------------------------------------------------
-- Only these columns, and only rows that are active. Everything else in the table stays admin-only.
drop policy if exists "Visitors can read shop products" on public.stationery_products;
create policy "Visitors can read shop products"
  on public.stationery_products for select to anon
  using (active);

grant select (id, name, category, unit, price, detail, image_url, tag, icon, sort_order, active)
  on public.stationery_products to anon;

-- Inventory view: same columns as before plus the shop columns, and untracked products never warn.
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
         when not p.track_stock then 'ok'
         when coalesce(s.quantity, 0) <= 0 then 'out'
         when coalesce(s.quantity, 0) <= p.low_stock_level then 'low'
         else 'ok'
       end as stock_status,
       p.image_url,
       p.detail,
       p.tag,
       p.icon,
       p.sort_order,
       p.track_stock
from public.stationery_products p
left join (
  select m.product_id, sum(m.quantity_change) as quantity, max(m.created_at) as last_movement_at
  from public.stationery_stock_movements m
  group by m.product_id
) s on s.product_id = p.id;

revoke all on table public.stationery_product_stock from public, anon, authenticated;
grant select on table public.stationery_product_stock to authenticated;

-- 4. The database prices every order -------------------------------------------------------------
create or replace function public.orders_apply_pricing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p_bw int; p_colour int; p_copy int; p_form int; p_binding int;
  n_copies int;
  n_pages int;
  rate int;
  amount numeric;
  v_elem jsonb;
  v_ref text;
  v_pid uuid;
  v_qty numeric;
  v_acc jsonb := '{}'::jsonb;
  v_lines jsonb;
  v_total numeric;
  v_count int;
begin
  -- Older versions of the website sent the service card title as the order type.
  if new.order_type = 'Document printing' then
    new.order_type := 'Printing';
  end if;

  -- Stationery purchases: every product is looked up here. Nothing the browser sends about prices is used.
  if new.order_type = 'Stationery purchase' then
    if jsonb_typeof(new.items) is distinct from 'array' or jsonb_array_length(new.items) not between 1 and 30 then
      raise exception 'Your bag is empty or has too many items.' using errcode = '22023';
    end if;

    for v_elem in select value from jsonb_array_elements(new.items) loop
      if jsonb_typeof(v_elem) is distinct from 'object' then
        raise exception 'An item in your bag is not valid.' using errcode = '22023';
      end if;
      v_ref := v_elem->>'id';
      if jsonb_typeof(v_elem->'quantity') is distinct from 'number' then
        raise exception 'An item in your bag has no valid quantity.' using errcode = '22023';
      end if;
      v_qty := (v_elem->>'quantity')::numeric;
      if v_qty <> trunc(v_qty) or v_qty < 1 or v_qty > 99 then
        raise exception 'Quantities must be whole numbers from 1 to 99.' using errcode = '22023';
      end if;

      -- New website: the product id. Older open pages sent the number 1 to 9, which map to SHOP-001 to SHOP-009.
      v_pid := null;
      if v_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        v_pid := v_ref::uuid;
      elsif v_ref ~ '^[1-9]$' then
        select id into v_pid from public.stationery_products where sku = 'SHOP-00' || v_ref;
      end if;

      if v_pid is null or not exists (select 1 from public.stationery_products where id = v_pid and active) then
        raise exception 'One of the products in your bag is no longer available. Please refresh the page.' using errcode = '22023';
      end if;

      v_acc := v_acc || jsonb_build_object(v_pid::text, coalesce((v_acc->>v_pid::text)::numeric, 0) + v_qty);
    end loop;

    select jsonb_agg(jsonb_build_object(
             'id', p.id, 'name', p.name, 'quantity', a.qty::int, 'price', p.price, 'line_total', p.price * a.qty::int
           ) order by p.sort_order, p.name),
           sum(p.price::numeric * a.qty),
           count(*)
      into v_lines, v_total, v_count
      from jsonb_each_text(v_acc) as e(pid, qty)
      cross join lateral (select e.qty::numeric as qty) a
      join public.stationery_products p on p.id = e.pid::uuid and p.active;

    if v_count is distinct from (select count(*) from jsonb_object_keys(v_acc)) then
      raise exception 'One of the products in your bag is no longer available. Please refresh the page.' using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_each_text(v_acc) as e(pid, qty) where e.qty::numeric > 99) then
      raise exception 'Quantities must be whole numbers from 1 to 99.' using errcode = '22023';
    end if;

    new.items := v_lines;
    new.total_amount := v_total;
    return new;
  end if;

  if new.order_type not in ('Printing', 'Photocopying', 'University form', 'Binding & finishing') then
    return new;
  end if;

  select
    coalesce(max(price) filter (where key = 'print_bw'), 100),
    coalesce(max(price) filter (where key = 'print_colour'), 200),
    coalesce(max(price) filter (where key = 'copy'), 100),
    coalesce(max(price) filter (where key = 'form_page'), 200),
    coalesce(max(price) filter (where key = 'binding'), 500)
  into p_bw, p_colour, p_copy, p_form, p_binding
  from public.price_list;

  n_copies := greatest(1, least(coalesce(new.copies, 1), 100));
  n_pages := coalesce(new.pages, 0);

  if new.order_type = 'Binding & finishing' then
    amount := n_copies * p_binding;
  else
    if n_pages < 1 then
      return new;  -- no page count sent (older website): keep the submitted total
    end if;
    rate := case new.order_type
      when 'Printing' then case when new.colour_mode = 'Colour' then p_colour else p_bw end
      when 'Photocopying' then p_copy
      else p_form
    end;
    amount := n_pages::numeric * n_copies * rate;
    if new.add_binding then
      amount := amount + n_copies * p_binding;
    end if;
  end if;

  new.total_amount := amount;
  return new;
end;
$$;

revoke all on function public.orders_apply_pricing() from public, anon, authenticated;
-- (The trigger orders_apply_pricing on public.orders already exists and now runs this version.)
