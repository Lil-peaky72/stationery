-- Logs stationery PRODUCT price changes (edited in the Inventory tab) in the same history as printing prices.
-- Run once in the Supabase SQL editor. Safe to run again.
-- Needs supabase/audit-price-changes.sql (the log table) and supabase/inventory.sql (the products table).
--
-- Adds only a trigger and its function. It does not change products, prices, orders or the log table.
-- Counting starts when this file is run. A logging problem can never block a price change.
-- The log shows the product name, and price_key is "product:" + the product's SKU.
--
-- Rollback:
--   drop trigger if exists stationery_log_product_price_change on public.stationery_products;
--   drop function if exists public.stationery_log_product_price_change();

create or replace function public.stationery_log_product_price_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    insert into public.stationery_price_log (price_key, label, old_price, new_price, changed_by)
    values ('product:' || coalesce(new.sku, new.id::text), new.name, old.price, new.price, auth.uid());
  exception when others then
    raise warning 'stationery_log_product_price_change: could not record change for %: %', new.name, sqlerrm;
  end;
  return null;
end
$$;

revoke all on function public.stationery_log_product_price_change() from public, anon, authenticated;

drop trigger if exists stationery_log_product_price_change on public.stationery_products;
create trigger stationery_log_product_price_change
  after update of price on public.stationery_products
  for each row
  when (old.price is distinct from new.price)
  execute function public.stationery_log_product_price_change();
