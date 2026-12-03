-- Stationery Management Dashboard, Phase 2: read-only printing operations report.
-- Run this file once in the Supabase SQL editor, AFTER supabase/management-reporting.sql
-- (it uses the helper functions created there). Safe to run again (create or replace).
--
-- Adds one function only. No tables, columns, triggers, policies, buckets or data are changed.
-- The function is SECURITY INVOKER, so the existing orders RLS (admins only) still applies,
-- and it also checks public.is_stationery_admin().
--
-- What the orders table can and cannot tell us about printing:
--   * An order's status is overwritten as it moves (Pending, Printing, Printed, Failed ...), so only the
--     CURRENT state is known. A job that failed and was retried successfully shows only as Printed.
--   * printed_at is set each time the status becomes Printed, so a reprint replaces the earlier time.
--   * No attempt log exists, so retried jobs and past failures cannot be counted.
-- The report therefore shows the live queue, outcomes by current status, pages and copies of printed
-- documents, and printing activity by the date an order was last marked Printed.
--
-- Rollback: drop function if exists public.mgmt_printing_report(timestamptz, timestamptz, text);

create or replace function public.mgmt_printing_report(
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

  with received as (
    -- Jobs received in the period: orders that came with a document (file may since be auto-deleted).
    select o.created_at,
           o.pages,
           coalesce(o.copies, 1) as copies,
           o.colour_mode,
           o.paper_size,
           o.add_binding,
           public.mgmt_doc_type(coalesce(o.file_name, o.file_path), o.mime_type) as doc_type,
           public.mgmt_status_group(o.status) as grp,
           (o.printed_at is not null
             or public.mgmt_status_group(o.status) in ('printed', 'ready', 'completed')) as is_printed
    from public.orders o
    where o.created_at >= p_from
      and o.created_at <  p_to
      and (o.file_path is not null or o.file_deleted_at is not null or o.file_name is not null)
  ),
  activity as (
    -- Printing activity: document orders last marked Printed inside the period, whenever they were placed.
    select o.printed_at,
           o.created_at,
           o.pages,
           coalesce(o.copies, 1) as copies
    from public.orders o
    where o.printed_at >= p_from
      and o.printed_at <  p_to
      and (o.file_path is not null or o.file_deleted_at is not null or o.file_name is not null)
  ),
  live as (
    -- The queue right now, whatever the date range. Orders whose file is already deleted cannot be printed.
    select public.mgmt_status_group(o.status) as grp,
           o.created_at,
           (lower(o.file_path) like '%.pdf') as is_pdf
    from public.orders o
    where o.file_path is not null
  )
  select jsonb_build_object(
    'live', (
      select jsonb_build_object(
        'printing_now',    count(*) filter (where grp = 'printing'),
        'failed_now',      count(*) filter (where grp = 'failed'),
        'waiting',         count(*) filter (where grp = 'pending'),
        'waiting_pdf',     count(*) filter (where grp = 'pending' and is_pdf),
        'waiting_word',    count(*) filter (where grp = 'pending' and not is_pdf),
        'oldest_waiting',  min(created_at) filter (where grp = 'pending')
      )
      from live
    ),
    'totals', (
      select jsonb_build_object(
        'jobs_received',        count(*),
        'jobs_printed',         count(*) filter (where is_printed),
        'jobs_pending',         count(*) filter (where grp = 'pending'),
        'jobs_printing',        count(*) filter (where grp = 'printing'),
        'jobs_failed',          count(*) filter (where grp = 'failed'),
        'jobs_cancelled',       count(*) filter (where grp = 'cancelled'),
        'pdf_jobs',             count(*) filter (where doc_type = 'PDF'),
        'word_jobs',            count(*) filter (where doc_type in ('DOC', 'DOCX')),
        'other_jobs',           count(*) filter (where doc_type = 'Other'),
        'pages_printed',        coalesce(sum(pages * copies) filter (where is_printed and coalesce(pages, 0) > 0), 0),
        'copies_printed',       coalesce(sum(copies) filter (where is_printed), 0),
        'printed_unknown_pages', count(*) filter (where is_printed and coalesce(pages, 0) < 1),
        'binding_jobs',         count(*) filter (where is_printed and add_binding)
      )
      from received
    ),
    'by_type', (
      select coalesce(jsonb_agg(t order by t.jobs desc), '[]'::jsonb)
      from (
        select doc_type,
               count(*) as jobs,
               count(*) filter (where is_printed) as printed,
               count(*) filter (where grp = 'failed') as failed
        from received
        group by doc_type
      ) t
    ),
    'by_colour', (
      select coalesce(jsonb_agg(t order by t.pages desc), '[]'::jsonb)
      from (
        select coalesce(colour_mode, 'Unspecified') as colour_mode,
               count(*) filter (where is_printed) as jobs,
               coalesce(sum(pages * copies) filter (where is_printed and coalesce(pages, 0) > 0), 0) as pages
        from received
        group by 1
        having count(*) filter (where is_printed) > 0
      ) t
    ),
    'by_paper', (
      select coalesce(jsonb_agg(t order by t.pages desc), '[]'::jsonb)
      from (
        select coalesce(paper_size, 'Unspecified') as paper_size,
               count(*) filter (where is_printed) as jobs,
               coalesce(sum(pages * copies) filter (where is_printed and coalesce(pages, 0) > 0), 0) as pages
        from received
        group by 1
        having count(*) filter (where is_printed) > 0
      ) t
    ),
    'turnaround', (
      -- Hours from order placed to last marked Printed. A reprint makes this look longer than it was.
      select jsonb_build_object(
        'jobs',         count(*),
        'avg_hours',    round((avg(extract(epoch from printed_at - created_at)) / 3600)::numeric, 1),
        'median_hours', round((percentile_cont(0.5) within group (order by extract(epoch from printed_at - created_at)) / 3600)::numeric, 1)
      )
      from activity
      where printed_at >= created_at
    ),
    'activity_totals', (
      select jsonb_build_object(
        'jobs',          count(*),
        'pages',         coalesce(sum(pages * copies) filter (where coalesce(pages, 0) > 0), 0),
        'copies',        coalesce(sum(copies), 0),
        'unknown_pages', count(*) filter (where coalesce(pages, 0) < 1)
      )
      from activity
    ),
    'series', (
      select coalesce(jsonb_agg(s order by s.bucket), '[]'::jsonb)
      from (
        select (date_trunc(p_granularity, printed_at at time zone 'Africa/Dar_es_Salaam'))::date as bucket,
               count(*) as jobs,
               coalesce(sum(pages * copies) filter (where coalesce(pages, 0) > 0), 0) as pages,
               coalesce(sum(copies), 0) as copies
        from activity
        group by 1
      ) s
    )
  )
  into result;

  return result;
end
$$;

-- Signed-in users only (the function itself requires an admin). New functions are granted to anon by default.
revoke all on function public.mgmt_printing_report(timestamptz, timestamptz, text) from public, anon;
grant execute on function public.mgmt_printing_report(timestamptz, timestamptz, text) to authenticated;
