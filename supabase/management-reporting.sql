-- Stationery Management Dashboard, Phase 1: read-only reporting functions.
-- Run this file once in the Supabase SQL editor, like the other files in this folder.
-- It is safe to run again (create or replace).
--
-- Adds functions only. No tables, columns, triggers, policies, buckets or data are changed.
-- Every function is SECURITY INVOKER, so the existing orders RLS (admins only) still applies,
-- and each public entry point also checks public.is_stationery_admin().
--
-- Rollback: see the DROP statements at the bottom of this file.

-- ---------------------------------------------------------------------------
-- Helper: map the order status to a reporting group. The statuses match the orders_status_check
-- constraint. This is the ONE place to edit if a status is ever added.
-- Matching ignores case and surrounding spaces.
-- ---------------------------------------------------------------------------
create or replace function public.mgmt_status_group(p_status text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case lower(btrim(coalesce(p_status, '')))
    when 'pending'              then 'pending'    -- received, not printed yet
    when 'printing'             then 'printing'   -- being printed now
    when 'printed'              then 'printed'    -- printed, not yet ready for collection
    when 'ready for collection' then 'ready'      -- waiting for the customer; paid on delivery
    when 'completed'            then 'completed'  -- handed over and paid (finished sale)
    when 'cancelled'            then 'cancelled'
    when 'canceled'             then 'cancelled'
    when 'failed'               then 'failed'
    else 'other'
  end
$$;

-- ---------------------------------------------------------------------------
-- Helper: document type from mime type, falling back to the file extension.
-- Returns NULL when the order has no document (for example binding-only orders).
-- ---------------------------------------------------------------------------
create or replace function public.mgmt_doc_type(p_file_name text, p_mime_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_file_name is null and p_mime_type is null then null
    when lower(coalesce(p_mime_type, '')) = 'application/pdf'
      or lower(coalesce(p_file_name, '')) like '%.pdf' then 'PDF'
    when lower(coalesce(p_mime_type, '')) = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      or lower(coalesce(p_file_name, '')) like '%.docx' then 'DOCX'
    when lower(coalesce(p_mime_type, '')) = 'application/msword'
      or lower(coalesce(p_file_name, '')) like '%.doc' then 'DOC'
    else 'Other'
  end
$$;

-- ---------------------------------------------------------------------------
-- KPIs for one period [p_from, p_to). All figures come from the orders table.
-- Periods are attributed by created_at because no completion timestamp is stored.
-- ---------------------------------------------------------------------------
create or replace function public.mgmt_kpis(p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'total_orders',                  count(*),
    'documents_received',            count(*) filter (where has_doc),
    'documents_printed',             count(*) filter (where has_doc and is_printed),
    'pending_documents',             count(*) filter (where has_doc and grp = 'pending'),
    'awaiting_collection',           count(*) filter (where grp = 'ready'),
    'completed_orders',              count(*) filter (where grp = 'completed'),
    'failed_orders',                 count(*) filter (where grp = 'failed'),
    'cancelled_orders',              count(*) filter (where grp = 'cancelled'),
    'unmapped_status_orders',        count(*) filter (where grp = 'other'),
    'booked_sales',                  coalesce(sum(total_amount) filter (where grp not in ('cancelled', 'failed')), 0),
    'completed_revenue',             coalesce(sum(total_amount) filter (where grp = 'completed'), 0),
    'awaiting_payment_on_delivery',  coalesce(sum(total_amount) filter (where grp in ('printed', 'ready')), 0)
  )
  from (
    select (o.file_path is not null or o.file_deleted_at is not null or o.file_name is not null) as has_doc,
           o.total_amount,
           public.mgmt_status_group(o.status) as grp,
           (o.printed_at is not null
             or public.mgmt_status_group(o.status) in ('printed', 'ready', 'completed')) as is_printed
    from public.orders o
    where o.created_at >= p_from
      and o.created_at <  p_to
  ) b
$$;

-- ---------------------------------------------------------------------------
-- Overview: current period and the immediately preceding period of equal length.
-- Percentage changes are calculated by the frontend (shown as n/a when previous = 0).
-- ---------------------------------------------------------------------------
create or replace function public.mgmt_overview(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if not public.is_stationery_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_to <= p_from then
    raise exception 'Invalid date range' using errcode = '22023';
  end if;

  return jsonb_build_object(
    'current',  public.mgmt_kpis(p_from, p_to),
    'previous', public.mgmt_kpis(p_from - (p_to - p_from), p_from)
  );
end
$$;

-- ---------------------------------------------------------------------------
-- Document analytics. Counts come from order metadata, never from storage, so
-- orders stay countable after their files are auto-deleted.
-- p_granularity: 'day' | 'week' (Monday start) | 'month'.
-- Buckets with no orders are omitted; the frontend fills the gaps.
-- ---------------------------------------------------------------------------
create or replace function public.mgmt_document_stats(
  p_from timestamptz,
  p_to timestamptz,
  p_granularity text default 'day'
)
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
  if p_granularity not in ('day', 'week', 'month') then
    raise exception 'Invalid granularity: %', p_granularity using errcode = '22023';
  end if;

  with base as (
    select o.created_at,
           o.pages,
           coalesce(o.copies, 1) as copies,
           o.file_deleted_at,
           public.mgmt_doc_type(coalesce(o.file_name, o.file_path), o.mime_type) as doc_type,
           public.mgmt_status_group(o.status) as grp,
           (o.printed_at is not null
             or public.mgmt_status_group(o.status) in ('printed', 'ready', 'completed')) as is_printed
    from public.orders o
    where o.created_at >= p_from
      and o.created_at <  p_to
      and (o.file_path is not null or o.file_deleted_at is not null or o.file_name is not null or o.mime_type is not null)
  )
  select jsonb_build_object(
    'totals', (
      select jsonb_build_object(
        'uploaded',             count(*),
        'printed',              count(*) filter (where is_printed),
        'pending',              count(*) filter (where grp = 'pending'),
        'failed',               count(*) filter (where grp = 'failed'),
        'auto_deleted',         count(*) filter (where file_deleted_at is not null),
        'pages_received',       coalesce(sum(pages), 0),
        'pages_printed',        coalesce(sum(pages * copies) filter (where is_printed), 0),
        'copies_printed',       coalesce(sum(copies) filter (where is_printed), 0),
        'orders_unknown_pages', count(*) filter (where coalesce(pages, 0) < 1)
      )
      from base
    ),
    'by_type', (
      select coalesce(jsonb_agg(t order by t.uploaded desc), '[]'::jsonb)
      from (
        select doc_type,
               count(*) as uploaded,
               count(*) filter (where is_printed) as printed,
               coalesce(sum(pages), 0) as pages,
               coalesce(sum(copies) filter (where is_printed), 0) as copies_printed,
               count(*) filter (where file_deleted_at is not null) as auto_deleted
        from base
        group by doc_type
      ) t
    ),
    'series', (
      select coalesce(jsonb_agg(s order by s.bucket), '[]'::jsonb)
      from (
        select (date_trunc(p_granularity, created_at at time zone 'Africa/Dar_es_Salaam'))::date as bucket,
               count(*) filter (where doc_type = 'PDF')   as pdf,
               count(*) filter (where doc_type = 'DOC')   as doc,
               count(*) filter (where doc_type = 'DOCX')  as docx,
               count(*) filter (where doc_type = 'Other') as other,
               count(*)                                   as total,
               count(*) filter (where is_printed)         as printed
        from base
        group by 1
      ) s
    )
  )
  into result;

  return result;
end
$$;

-- ---------------------------------------------------------------------------
-- Sales and financial report.
--   booked_sales      = total_amount of orders that are not cancelled or failed
--   completed_revenue = total_amount of Completed orders (customers pay on delivery)
--   awaiting_payment  = total_amount of Printed and Ready for collection orders (not yet paid)
--   in_progress_value = total_amount of Pending and Printing orders
-- No payment or cost records exist, so there is no profit and no recorded-payment figure.
-- ---------------------------------------------------------------------------
create or replace function public.mgmt_sales_report(
  p_from timestamptz,
  p_to timestamptz,
  p_granularity text default 'day'
)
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
  if p_granularity not in ('day', 'week', 'month') then
    raise exception 'Invalid granularity: %', p_granularity using errcode = '22023';
  end if;

  with base as (
    select o.created_at,
           o.order_type,
           coalesce(o.total_amount, 0) as total_amount,
           o.colour_mode,
           o.paper_size,
           o.add_binding,
           o.pages,
           public.mgmt_doc_type(coalesce(o.file_name, o.file_path), o.mime_type) as doc_type,
           public.mgmt_status_group(o.status) as grp
    from public.orders o
    where o.created_at >= p_from
      and o.created_at <  p_to
  )
  select jsonb_build_object(
    'totals', (
      select jsonb_build_object(
        'orders_total',                 count(*),
        'orders_booked',                count(*) filter (where grp not in ('cancelled', 'failed')),
        'orders_completed',             count(*) filter (where grp = 'completed'),
        'booked_sales',                 coalesce(sum(total_amount) filter (where grp not in ('cancelled', 'failed')), 0),
        'completed_revenue',            coalesce(sum(total_amount) filter (where grp = 'completed'), 0),
        'awaiting_payment_on_delivery', coalesce(sum(total_amount) filter (where grp in ('printed', 'ready')), 0),
        'in_progress_value',            coalesce(sum(total_amount) filter (where grp in ('pending', 'printing')), 0),
        'avg_booked_order_value',
          round(sum(total_amount) filter (where grp not in ('cancelled', 'failed'))
                / nullif(count(*) filter (where grp not in ('cancelled', 'failed')), 0)),
        'avg_completed_order_value',
          round(sum(total_amount) filter (where grp = 'completed')
                / nullif(count(*) filter (where grp = 'completed'), 0)),
        'binding_orders',
          count(*) filter (where grp not in ('cancelled', 'failed')
                           and (add_binding or order_type = 'Binding & finishing'))
      )
      from base
    ),
    'by_service', (
      select coalesce(jsonb_agg(t order by t.completed_revenue desc, t.booked_sales desc), '[]'::jsonb)
      from (
        select coalesce(order_type, 'Unspecified') as service,
               count(*) filter (where grp not in ('cancelled', 'failed')) as orders_booked,
               count(*) filter (where grp = 'completed') as orders_completed,
               coalesce(sum(total_amount) filter (where grp not in ('cancelled', 'failed')), 0) as booked_sales,
               coalesce(sum(total_amount) filter (where grp = 'completed'), 0) as completed_revenue
        from base
        group by 1
      ) t
    ),
    'by_doc_type', (
      select coalesce(jsonb_agg(t order by t.completed_revenue desc, t.booked_sales desc), '[]'::jsonb)
      from (
        select coalesce(doc_type, 'No document') as doc_type,
               count(*) filter (where grp not in ('cancelled', 'failed')) as orders_booked,
               coalesce(sum(total_amount) filter (where grp not in ('cancelled', 'failed')), 0) as booked_sales,
               coalesce(sum(total_amount) filter (where grp = 'completed'), 0) as completed_revenue
        from base
        group by 1
      ) t
    ),
    'by_colour_mode', (
      select coalesce(jsonb_agg(t order by t.booked_sales desc), '[]'::jsonb)
      from (
        select coalesce(colour_mode, 'Unspecified') as colour_mode,
               count(*) filter (where grp not in ('cancelled', 'failed')) as orders_booked,
               coalesce(sum(total_amount) filter (where grp not in ('cancelled', 'failed')), 0) as booked_sales
        from base
        group by 1
      ) t
    ),
    'by_paper_size', (
      select coalesce(jsonb_agg(t order by t.booked_sales desc), '[]'::jsonb)
      from (
        select coalesce(paper_size, 'Unspecified') as paper_size,
               count(*) filter (where grp not in ('cancelled', 'failed')) as orders_booked,
               coalesce(sum(total_amount) filter (where grp not in ('cancelled', 'failed')), 0) as booked_sales
        from base
        group by 1
      ) t
    ),
    'series', (
      select coalesce(jsonb_agg(s order by s.bucket), '[]'::jsonb)
      from (
        select (date_trunc(p_granularity, created_at at time zone 'Africa/Dar_es_Salaam'))::date as bucket,
               count(*) filter (where grp not in ('cancelled', 'failed')) as orders_booked,
               coalesce(sum(total_amount) filter (where grp not in ('cancelled', 'failed')), 0) as booked_sales,
               coalesce(sum(total_amount) filter (where grp = 'completed'), 0) as completed_revenue
        from base
        group by 1
      ) s
    ),
    -- Amounts are recomputed server-side by orders_apply_pricing only for known order types
    -- with a page count. These counts show how many orders in the range kept a submitted total.
    'data_quality', (
      select jsonb_build_object(
        'orders_missing_pages',
          count(*) filter (where order_type in ('Printing', 'Photocopying', 'University form')
                           and coalesce(pages, 0) < 1),
        'orders_unrecognised_type',
          count(*) filter (where order_type is null
                           or order_type not in ('Printing', 'Photocopying', 'University form', 'Binding & finishing')),
        'orders_unmapped_status',
          count(*) filter (where grp = 'other')
      )
      from base
    )
  )
  into result;

  return result;
end
$$;

-- ---------------------------------------------------------------------------
-- Permissions: signed-in users only (the functions themselves require an admin).
-- Supabase grants new functions to anon by default, so anon is revoked explicitly.
-- ---------------------------------------------------------------------------
revoke all on function public.mgmt_status_group(text)                              from public, anon;
revoke all on function public.mgmt_doc_type(text, text)                            from public, anon;
revoke all on function public.mgmt_kpis(timestamptz, timestamptz)                  from public, anon;
revoke all on function public.mgmt_overview(timestamptz, timestamptz)              from public, anon;
revoke all on function public.mgmt_document_stats(timestamptz, timestamptz, text)  from public, anon;
revoke all on function public.mgmt_sales_report(timestamptz, timestamptz, text)    from public, anon;

grant execute on function public.mgmt_status_group(text)                              to authenticated;
grant execute on function public.mgmt_doc_type(text, text)                            to authenticated;
grant execute on function public.mgmt_kpis(timestamptz, timestamptz)                  to authenticated;
grant execute on function public.mgmt_overview(timestamptz, timestamptz)              to authenticated;
grant execute on function public.mgmt_document_stats(timestamptz, timestamptz, text)  to authenticated;
grant execute on function public.mgmt_sales_report(timestamptz, timestamptz, text)    to authenticated;

-- ---------------------------------------------------------------------------
-- Rollback (run only if you want to remove Phase 1 from the database):
--   drop function if exists public.mgmt_sales_report(timestamptz, timestamptz, text);
--   drop function if exists public.mgmt_document_stats(timestamptz, timestamptz, text);
--   drop function if exists public.mgmt_overview(timestamptz, timestamptz);
--   drop function if exists public.mgmt_kpis(timestamptz, timestamptz);
--   drop function if exists public.mgmt_doc_type(text, text);
--   drop function if exists public.mgmt_status_group(text);
-- ---------------------------------------------------------------------------
