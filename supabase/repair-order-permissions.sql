-- Fixes error 42501 ("permission denied") when a customer submits an order.
-- Safe to run more than once. Run it in the stationery Supabase project.

alter table public.orders enable row level security;

grant usage on schema public to anon, authenticated;

-- Customers (not signed in) may add an order, and only these columns.
revoke insert on public.orders from anon, authenticated;
grant insert (
  reference, customer_name, registration_number, phone, order_type, details, items,
  total_amount, file_path, file_name, mime_type,
  copies, paper_size, colour_mode, pages, add_binding
) on public.orders to anon, authenticated;

drop policy if exists "Public can submit orders" on public.orders;
create policy "Public can submit orders"
on public.orders for insert
to anon, authenticated
with check (
  length(trim(customer_name)) between 2 and 120
  and length(trim(phone)) between 5 and 30
  and length(trim(reference)) between 8 and 30
  and status = 'Pending'
);

-- Prices are read by the order form.
grant select on public.price_list to anon, authenticated;

-- Tracking by reference number.
grant execute on function public.track_stationery_order(text) to anon, authenticated;
