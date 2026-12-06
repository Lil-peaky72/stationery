import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../../lib/supabase.js';
import { formatTZS } from '../../orders/pricing.js';
import { dateKey, fetchOrdersInRange } from '../sales/analytics.js';
import {
  PRESETS, ageLabel, allowedGranularities, defaultGranularity, durationLabel, fillSeries, fmtNum, loadManagement,
  percentChange, presetRange, previousRange, rangeProblem, shortNumber, todayKey
} from './management.js';
import { downloadManagementWorkbook } from './exportManagement.js';
import './management.css';

const GRANULARITY_LABELS = { day: 'Daily', week: 'Weekly', month: 'Monthly' };

// ---------------------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------------------

function Delta({ current, previous, goodWhen = 'up' }) {
  const change = percentChange(current, previous);
  if (change === null) return <em className="mg-delta flat">New: none before</em>;
  if (change === 0) return <em className="mg-delta flat">No change</em>;
  const up = change > 0;
  const tone = goodWhen === 'neutral' ? 'flat' : ((goodWhen === 'up') === up ? 'good' : 'bad');
  return <em className={'mg-delta ' + tone}>{up ? '▲' : '▼'} {Math.abs(change).toFixed(1)}%</em>;
}

function Kpi({ label, value, hint, compare, tone }) {
  return (
    <div className={'mg-kpi' + (tone ? ' ' + tone : '')}>
      <small>{label}</small>
      <strong>{value}</strong>
      {compare && <><Delta current={compare.current} previous={compare.previous} goodWhen={compare.goodWhen} /><span className="mg-prev">Previous: {compare.format(compare.previous)}</span></>}
      {hint && <span className="mg-hint">{hint}</span>}
    </div>
  );
}

function niceCeil(max) {
  if (max <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const n = max / magnitude;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * magnitude;
}

function Legend({ segments }) {
  return (
    <div className="mg-legend">
      {segments.map((segment) => <span key={segment.key}><i className={segment.cls} />{segment.label}</span>)}
    </div>
  );
}

// Stacked bar chart drawn with SVG. Each bar is one day, week or month.
function BarChart({ series, segments, format, ariaLabel, counts = false }) {
  const width = 760;
  const height = 240;
  const pad = { top: 14, right: 12, bottom: 30, left: 46 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const totals = series.map((bucket) => segments.reduce((sum, segment) => sum + (Number(bucket[segment.key]) || 0), 0));
  const max = Math.max(...totals, 0);
  const niceMax = counts ? Math.max(4, Math.ceil(max / 4) * 4) : niceCeil(max);
  const step = innerW / Math.max(series.length, 1);
  const barW = Math.max(2, Math.min(34, step * 0.7));
  const labelEvery = Math.max(1, Math.ceil(series.length / 8));

  return (
    <svg className="admin-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel}>
      {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
        const y = pad.top + innerH - tick * innerH;
        return (
          <g key={tick}>
            <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} className="chart-grid" />
            <text x={pad.left - 8} y={y + 3} textAnchor="end" className="chart-axis">{shortNumber(tick * niceMax)}</text>
          </g>
        );
      })}
      {series.map((bucket, index) => {
        const x = pad.left + index * step + (step - barW) / 2;
        let offset = 0;
        const tooltip = [bucket.label, ...segments.map((segment) => `${segment.label}: ${format(Number(bucket[segment.key]) || 0)}`)].join('\n');
        return (
          <g key={bucket.key}>
            {segments.map((segment) => {
              const value = Number(bucket[segment.key]) || 0;
              const barH = (value / niceMax) * innerH;
              const y = pad.top + innerH - offset - barH;
              offset += barH;
              return barH > 0 ? <rect key={segment.key} x={x} y={y} width={barW} height={Math.max(barH, 1)} className={segment.cls} /> : null;
            })}
            <rect x={pad.left + index * step} y={pad.top} width={step} height={innerH} fill="transparent"><title>{tooltip}</title></rect>
            {index % labelEvery === 0 && <text x={x + barW / 2} y={height - 10} textAnchor="middle" className="chart-axis">{bucket.label}</text>}
          </g>
        );
      })}
    </svg>
  );
}

// A table whose columns can be sorted by clicking the heading.
function SortableTable({ rows, columns, initialSort, highlightFirst = false, emptyText = 'Nothing to show for this period.' }) {
  const [sort, setSort] = useState(initialSort);
  const sorted = useMemo(() => {
    const direction = sort.dir === 'asc' ? 1 : -1;
    const column = columns.find((item) => item.key === sort.key);
    return [...rows].sort((a, b) => {
      if (column?.numeric) return (Number(a[sort.key]) - Number(b[sort.key])) * direction;
      return String(a[sort.key]).localeCompare(String(b[sort.key])) * direction;
    });
  }, [rows, columns, sort]);

  if (!rows.length) return <p className="mg-empty">{emptyText}</p>;
  const toggle = (key) => setSort((current) => (current.key === key ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));

  return (
    <div className="mg-table-wrap">
      <table className="mg-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} className={column.numeric ? 'num' : undefined} aria-sort={sort.key === column.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                <button type="button" onClick={() => toggle(column.key)}>
                  {column.label}{sort.key === column.key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, index) => (
            <tr key={row[columns[0].key]}>
              {columns.map((column, i) => (
                <td key={column.key} className={column.numeric ? 'num' : undefined}>
                  {column.format ? column.format(row[column.key], row) : row[column.key]}
                  {highlightFirst && i === 0 && index === 0 && sort.key === initialSort.key && sort.dir === 'desc' && <span className="mg-badge">Best</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------------------

function OverviewTab({ overview, loadedRange }) {
  const cur = overview.current;
  const prev = overview.previous;
  const count = (key, label, goodWhen) => ({ label, value: fmtNum(cur[key]), compare: { current: cur[key], previous: prev[key], goodWhen, format: fmtNum } });
  const money = (key, label, goodWhen, hint) => ({ label, value: formatTZS(cur[key]), hint, compare: { current: cur[key], previous: prev[key], goodWhen, format: formatTZS } });
  const cards = [
    count('total_orders', 'Total orders', 'up'),
    count('documents_received', 'Documents received', 'up'),
    count('documents_printed', 'Documents printed', 'up'),
    count('pending_documents', 'Pending documents', 'neutral'),
    count('awaiting_collection', 'Awaiting collection', 'neutral'),
    count('completed_orders', 'Completed orders', 'up'),
    count('failed_orders', 'Failed orders', 'down'),
    count('cancelled_orders', 'Cancelled orders', 'down'),
    money('completed_revenue', 'Completed revenue', 'up', 'Orders with status Completed'),
    money('booked_sales', 'Booked sales', 'up', 'All orders except Cancelled and Failed'),
    money('awaiting_payment_on_delivery', 'Awaiting payment on delivery', 'neutral', 'Printed and Ready for collection orders')
  ];
  const previous = previousRange(loadedRange);
  return (
    <>
      <div className="mg-kpis">{cards.map((card) => <Kpi key={card.label} {...card} />)}</div>
      <p className="mg-note">
        Changes compare {loadedRange.from} to {loadedRange.to} with the previous {loadedRange.from === loadedRange.to ? 'day' : 'period of the same length'} ({previous.from} to {previous.to}).
        Orders are grouped by the date they were placed, because no completion date is stored.
        Customers pay on delivery and no payment records exist, so unpaid amounts come from order status, not from recorded payments.
      </p>
    </>
  );
}

function DocumentsTab({ documents, loadedRange, granularity }) {
  const t = documents.totals;
  const series = useMemo(
    () => fillSeries(documents.series, loadedRange.from, loadedRange.to, granularity, { pdf: 0, doc: 0, docx: 0, other: 0, total: 0, printed: 0 }),
    [documents.series, loadedRange, granularity]
  );
  const segments = [
    { key: 'pdf', label: 'PDF', cls: 'seg-pdf' },
    { key: 'docx', label: 'DOCX', cls: 'seg-docx' },
    { key: 'doc', label: 'DOC', cls: 'seg-doc' },
    { key: 'other', label: 'Other', cls: 'seg-other' }
  ];
  const columns = [
    { key: 'doc_type', label: 'Type' },
    { key: 'uploaded', label: 'Uploaded', numeric: true, format: fmtNum },
    { key: 'printed', label: 'Printed', numeric: true, format: fmtNum },
    { key: 'pages', label: 'Pages', numeric: true, format: fmtNum },
    { key: 'copies_printed', label: 'Copies printed', numeric: true, format: fmtNum },
    { key: 'auto_deleted', label: 'Files auto-deleted', numeric: true, format: fmtNum }
  ];
  return (
    <>
      <div className="mg-kpis">
        <Kpi label="Documents uploaded" value={fmtNum(t.uploaded)} hint="PDF, DOC, DOCX and other types" />
        <Kpi label="Processed (printed)" value={fmtNum(t.printed)} hint="Documents on orders that have been printed" />
        <Kpi label="Pending documents" value={fmtNum(t.pending)} />
        <Kpi label="Failed document jobs" value={fmtNum(t.failed)} />
        <Kpi label="Files auto-deleted" value={fmtNum(t.auto_deleted)} hint="Removed after 48 hours; the order record stays" />
        <Kpi label="Pages received" value={fmtNum(t.pages_received)} hint="Pages in the uploaded documents" />
        <Kpi label="Pages printed" value={fmtNum(t.pages_printed)} hint="Pages × copies on printed orders" />
        <Kpi label="Copies printed" value={fmtNum(t.copies_printed)} />
      </div>

      <section className="admin-panel">
        <div className="admin-panel-title"><div><h2>Documents by type</h2><p>Counted from order records, so deleted files still count</p></div></div>
        <SortableTable rows={documents.by_type} columns={columns} initialSort={{ key: 'uploaded', dir: 'desc' }} emptyText="No documents were uploaded in this period." />
      </section>

      <section className="admin-panel">
        <div className="admin-panel-title"><div><h2>Documents uploaded ({GRANULARITY_LABELS[granularity].toLowerCase()})</h2><p>{loadedRange.from} to {loadedRange.to}</p></div></div>
        {t.uploaded === 0
          ? <p className="mg-empty">No documents were uploaded in this period.</p>
          : <><Legend segments={segments} /><BarChart series={series} segments={segments} counts format={fmtNum} ariaLabel={`Documents uploaded per ${granularity}, by type`} /></>}
      </section>

      {t.orders_unknown_pages > 0 && (
        <p className="mg-note">{fmtNum(t.orders_unknown_pages)} {t.orders_unknown_pages === 1 ? 'document has' : 'documents have'} no page count (for example some Word files), so page totals may be understated.</p>
      )}
    </>
  );
}

function FinancialTab({ sales, loadedRange, granularity }) {
  const t = sales.totals;
  const series = useMemo(
    () => fillSeries(sales.series, loadedRange.from, loadedRange.to, granularity, { orders_booked: 0, booked_sales: 0, completed_revenue: 0 })
      .map((bucket) => ({ ...bucket, open: Math.max(0, Number(bucket.booked_sales) - Number(bucket.completed_revenue)) })),
    [sales.series, loadedRange, granularity]
  );
  const segments = [
    { key: 'completed_revenue', label: 'Completed', cls: 'seg-dark' },
    { key: 'open', label: 'Not yet completed', cls: 'seg-light' }
  ];
  const money = (value) => formatTZS(value);
  const orders = (value) => fmtNum(value);
  const serviceColumns = [
    { key: 'service', label: 'Service' },
    { key: 'orders_booked', label: 'Orders', numeric: true, format: orders },
    { key: 'booked_sales', label: 'Booked sales', numeric: true, format: money },
    { key: 'completed_revenue', label: 'Completed revenue', numeric: true, format: money }
  ];
  const docColumns = [{ ...serviceColumns[0], key: 'doc_type', label: 'Document type' }, ...serviceColumns.slice(1)];
  const colourColumns = [
    { key: 'colour_mode', label: 'Colour' },
    { key: 'orders_booked', label: 'Orders', numeric: true, format: orders },
    { key: 'booked_sales', label: 'Booked sales', numeric: true, format: money }
  ];
  const paperColumns = [{ ...colourColumns[0], key: 'paper_size', label: 'Paper size' }, ...colourColumns.slice(1)];
  const quality = sales.data_quality || {};

  return (
    <>
      <div className="mg-kpis">
        <Kpi label="Completed revenue" value={formatTZS(t.completed_revenue)} hint={`${fmtNum(t.orders_completed)} completed ${t.orders_completed === 1 ? 'order' : 'orders'}`} />
        <Kpi label="Booked sales" value={formatTZS(t.booked_sales)} hint={`${fmtNum(t.orders_booked)} ${t.orders_booked === 1 ? 'order' : 'orders'}, excluding Cancelled and Failed`} />
        <Kpi label="Awaiting payment on delivery" value={formatTZS(t.awaiting_payment_on_delivery)} hint="Printed and Ready for collection" />
        <Kpi label="In progress" value={formatTZS(t.in_progress_value)} hint="Pending and Printing orders" />
        <Kpi label="Average order value" value={t.avg_booked_order_value === null ? 'n/a' : formatTZS(t.avg_booked_order_value)} hint="Booked orders" />
        <Kpi label="Average completed order" value={t.avg_completed_order_value === null ? 'n/a' : formatTZS(t.avg_completed_order_value)} hint="Completed orders only" />
        <Kpi label="Orders with binding" value={fmtNum(t.binding_orders)} />
      </div>

      <section className="admin-panel">
        <div className="admin-panel-title"><div><h2>Sales ({GRANULARITY_LABELS[granularity].toLowerCase()})</h2><p>Booked sales, with the completed part in the darker colour</p></div></div>
        {t.orders_booked === 0
          ? <p className="mg-empty">No sales in this period.</p>
          : <><Legend segments={segments} /><BarChart series={series} segments={segments} format={money} ariaLabel={`Sales per ${granularity}, highest ${formatTZS(Math.max(...series.map((b) => Number(b.booked_sales)), 0))}`} /></>}
      </section>

      <div className="admin-two-col">
        <section className="admin-panel">
          <div className="admin-panel-title"><div><h2>Revenue by service</h2><p>The best performing service is marked</p></div></div>
          <SortableTable rows={sales.by_service} columns={serviceColumns} initialSort={{ key: 'completed_revenue', dir: 'desc' }} highlightFirst emptyText="No orders in this period." />
        </section>
        <section className="admin-panel">
          <div className="admin-panel-title"><div><h2>Revenue by document type</h2><p>Orders without a file show as No document</p></div></div>
          <SortableTable rows={sales.by_doc_type} columns={docColumns} initialSort={{ key: 'completed_revenue', dir: 'desc' }} emptyText="No orders in this period." />
        </section>
      </div>

      <div className="admin-two-col">
        <section className="admin-panel">
          <div className="admin-panel-title"><div><h2>Colour or black and white</h2></div></div>
          <SortableTable rows={sales.by_colour_mode} columns={colourColumns} initialSort={{ key: 'booked_sales', dir: 'desc' }} emptyText="No orders in this period." />
        </section>
        <section className="admin-panel">
          <div className="admin-panel-title"><div><h2>Paper size</h2></div></div>
          <SortableTable rows={sales.by_paper_size} columns={paperColumns} initialSort={{ key: 'booked_sales', dir: 'desc' }} emptyText="No orders in this period." />
        </section>
      </div>

      {(quality.orders_missing_pages > 0 || quality.orders_unrecognised_type > 0) && (
        <p className="mg-warning">
          {quality.orders_missing_pages > 0 && `${fmtNum(quality.orders_missing_pages)} ${quality.orders_missing_pages === 1 ? 'order has' : 'orders have'} no page count, so ${quality.orders_missing_pages === 1 ? 'its' : 'their'} amount was not recalculated by the shop's pricing rules. `}
          {quality.orders_unrecognised_type > 0 && `${fmtNum(quality.orders_unrecognised_type)} ${quality.orders_unrecognised_type === 1 ? 'order has' : 'orders have'} a service that the pricing rules do not cover.`}
        </p>
      )}
      <p className="mg-note">
        Amounts are the order totals recorded by the system. Customers pay on delivery and no payment records are stored, so “awaiting payment” is based on order status.
        Profit is not shown because no cost data exists. The Sales analytics tab has the per-day sales chart and orders by status.
      </p>
    </>
  );
}

function PrintingTab({ printing, printingError, history, historyError, loadedRange, granularity }) {
  const series = useMemo(
    () => (printing ? fillSeries(printing.series, loadedRange.from, loadedRange.to, granularity, { jobs: 0, pages: 0, copies: 0 }) : []),
    [printing, loadedRange, granularity]
  );
  if (!printing) {
    return <p className="mg-warning" role="alert">{printingError || 'The printing report could not be loaded.'}</p>;
  }

  const live = printing.live;
  const t = printing.totals;
  const a = printing.activity_totals;
  const turnaround = printing.turnaround;
  const typeColumns = [
    { key: 'doc_type', label: 'Document type' },
    { key: 'jobs', label: 'Received', numeric: true, format: fmtNum },
    { key: 'printed', label: 'Printed', numeric: true, format: fmtNum },
    { key: 'failed', label: 'Still failed', numeric: true, format: fmtNum }
  ];
  const colourColumns = [
    { key: 'colour_mode', label: 'Colour' },
    { key: 'jobs', label: 'Jobs printed', numeric: true, format: fmtNum },
    { key: 'pages', label: 'Pages printed', numeric: true, format: fmtNum }
  ];
  const paperColumns = [{ ...colourColumns[0], key: 'paper_size', label: 'Paper size' }, ...colourColumns.slice(1)];
  const pagesSegments = [{ key: 'pages', label: 'Pages printed', cls: 'seg-dark' }];
  const jobsSegments = [{ key: 'jobs', label: 'Jobs printed', cls: 'seg-pdf' }];

  return (
    <>
      <h3 className="mg-section-title" style={{ marginTop: 0 }}>Right now</h3>
      <div className="mg-kpis">
        <Kpi label="Printing now" value={fmtNum(live.printing_now)} hint="Orders with status Printing" />
        <Kpi label="Failed, needs attention" value={fmtNum(live.failed_now)} tone={live.failed_now > 0 ? 'attn' : undefined} hint="Orders with status Failed; retry them in Orders & printing" />
        <Kpi label="Waiting to print" value={fmtNum(live.waiting)} hint={`${fmtNum(live.waiting_pdf)} PDF, ${fmtNum(live.waiting_word)} Word or other (printed by hand)`} />
        <Kpi label="Longest wait" value={live.oldest_waiting ? ageLabel(live.oldest_waiting) : 'None'} hint="Age of the oldest order still Pending" />
      </div>

      <h3 className="mg-section-title">Jobs received in this period</h3>
      <div className="mg-kpis">
        <Kpi label="Printing jobs received" value={fmtNum(t.jobs_received)} hint="Orders that came with a document" />
        <Kpi label="Successfully printed" value={fmtNum(t.jobs_printed)} hint="Printed, ready for collection or completed" />
        <Kpi label="Still failed" value={fmtNum(t.jobs_failed)} hint="Jobs that failed and were later retried successfully show as printed" tone={t.jobs_failed > 0 ? 'attn' : undefined} />
        {!history && <Kpi label="Retried jobs" value="Not recorded" tone="muted" hint={historyError ? 'Could not load retry history: ' + historyError : 'Not tracked yet. Run supabase/print-status-history.sql to start counting retries'} />}
        <Kpi label="Pages printed" value={fmtNum(t.pages_printed)} hint="Pages × copies of printed jobs" />
        <Kpi label="Copies printed" value={fmtNum(t.copies_printed)} />
        <Kpi label="Average time to print" value={durationLabel(turnaround.avg_hours)} hint={turnaround.jobs > 0 ? `Median ${durationLabel(turnaround.median_hours)}, from order to marked Printed` : 'No jobs were printed in this period'} />
      </div>

      {history && (
        <>
          <h3 className="mg-section-title">Print attempts and retries</h3>
          <div className="mg-kpis">
            <Kpi label="Print attempts" value={fmtNum(history.print_attempts)} hint="Times a job was sent to the printer" />
            <Kpi label="Failed attempts" value={fmtNum(history.failed_attempts)} tone={history.failed_attempts > 0 ? 'attn' : undefined} hint={`${fmtNum(history.jobs_failed_at_least_once)} ${history.jobs_failed_at_least_once === 1 ? 'job' : 'jobs'} failed at least once`} />
            <Kpi label="Retried after failure" value={fmtNum(history.retries_after_failure)} hint="Failed jobs sent to print again" />
            <Kpi label="Failed, then printed" value={fmtNum(history.failed_then_printed)} hint="Jobs that failed in this period and are now printed" />
            <Kpi label="Reprints" value={fmtNum(history.reprints)} hint="Printed jobs sent to print again" />
          </div>
          <p className="mg-note">
            Retries are counted from {history.tracking_since ? dateKey(history.tracking_since) : 'the day tracking was switched on'}, when status tracking was installed; earlier retries were never recorded.
            {history.tracking_since && loadedRange.from < dateKey(history.tracking_since) && ' This period starts before that date, so these counts are partial.'}
            {' '}Jobs printed by hand (for example Word files set straight to Printed) are not print attempts.
          </p>
        </>
      )}

      <div className="admin-two-col">
        <section className="admin-panel">
          <div className="admin-panel-title"><div><h2>Pages printed ({granularity === 'day' ? 'daily' : granularity === 'week' ? 'weekly' : 'monthly'})</h2><p>By the date the order was marked Printed</p></div></div>
          {a.jobs === 0
            ? <p className="mg-empty">Nothing was printed in this period.</p>
            : <BarChart series={series} segments={pagesSegments} format={fmtNum} ariaLabel={`Pages printed per ${granularity}`} />}
        </section>
        <section className="admin-panel">
          <div className="admin-panel-title"><div><h2>Jobs printed ({granularity === 'day' ? 'daily' : granularity === 'week' ? 'weekly' : 'monthly'})</h2><p>{fmtNum(a.jobs)} {a.jobs === 1 ? 'job' : 'jobs'}, {fmtNum(a.copies)} {a.copies === 1 ? 'copy' : 'copies'} in total</p></div></div>
          {a.jobs === 0
            ? <p className="mg-empty">Nothing was printed in this period.</p>
            : <BarChart series={series} segments={jobsSegments} counts format={fmtNum} ariaLabel={`Jobs printed per ${granularity}`} />}
        </section>
      </div>

      <section className="admin-panel">
        <div className="admin-panel-title"><div><h2>Jobs by document type</h2><p>PDFs can be sent to the printer; Word files are printed by hand</p></div></div>
        <SortableTable rows={printing.by_type} columns={typeColumns} initialSort={{ key: 'jobs', dir: 'desc' }} emptyText="No printing jobs were received in this period." />
      </section>

      <div className="admin-two-col">
        <section className="admin-panel">
          <div className="admin-panel-title"><div><h2>Colour or black and white</h2></div></div>
          <SortableTable rows={printing.by_colour} columns={colourColumns} initialSort={{ key: 'pages', dir: 'desc' }} emptyText="No jobs were printed in this period." />
        </section>
        <section className="admin-panel">
          <div className="admin-panel-title"><div><h2>Paper size</h2></div></div>
          <SortableTable rows={printing.by_paper} columns={paperColumns} initialSort={{ key: 'pages', dir: 'desc' }} emptyText="No jobs were printed in this period." />
        </section>
      </div>

      {(t.printed_unknown_pages > 0 || a.unknown_pages > 0) && (
        <p className="mg-note">{fmtNum(Math.max(t.printed_unknown_pages, a.unknown_pages))} printed {Math.max(t.printed_unknown_pages, a.unknown_pages) === 1 ? 'job has' : 'jobs have'} no page count (for example some Word files), so page totals may be understated.</p>
      )}
      <p className="mg-note">
        “Right now” always shows the current queue, whatever dates are chosen. Jobs received are grouped by the date the order was placed; the charts use the date an order was last marked Printed, so a reprint replaces the earlier date.
        {history ? 'The cards above come from the status history; the totals in the tables use each order’s current status.' : 'The system keeps only the current status of each order, so failed attempts that were later retried and the number of retries are not recorded.'}
        {' '}Orders without a document (for example binding-only or photocopying) are not counted as printing jobs.
      </p>
    </>
  );
}

// ---------------------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------------------

export default function ManagementDashboard({ notify }) {
  const [preset, setPreset] = useState('month30');
  const [range, setRange] = useState(() => presetRange('month30'));
  const [granularity, setGranularity] = useState(() => defaultGranularity(presetRange('month30')));
  const [tab, setTab] = useState('overview');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const latestRequest = useRef(0);

  const problem = useMemo(() => rangeProblem(range), [range]);
  const allowed = useMemo(() => (problem ? ['week', 'month'] : allowedGranularities(range)), [range, problem]);

  const applyRange = useCallback((next) => {
    setRange(next);
    if (!rangeProblem(next)) setGranularity(defaultGranularity(next));
  }, []);

  const load = useCallback(async () => {
    if (problem || !allowed.includes(granularity)) return;
    const requestId = latestRequest.current + 1;
    latestRequest.current = requestId;
    setLoading(true);
    setError('');
    try {
      const result = await loadManagement(supabase, range, granularity);
      if (requestId !== latestRequest.current) return;
      setData({ ...result, range: { ...range }, granularity });
    } catch (failure) {
      if (requestId !== latestRequest.current) return;
      setError(failure?.message || 'unknown error');
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, [range, granularity, problem, allowed]);

  useEffect(() => { load(); }, [load]);

  function choosePreset(id) {
    setPreset(id);
    applyRange(presetRange(id));
  }

  function changeDate(key, value) {
    setPreset('custom');
    applyRange({ ...range, [key]: value });
  }

  async function exportExcel() {
    if (!data) return;
    setExporting(true);
    try {
      const orders = await fetchOrdersInRange(supabase, data.range.from, data.range.to);
      await downloadManagementWorkbook({ ...data, orders });
    } catch (failure) {
      notify('Could not create the Excel file: ' + (failure?.message || 'unknown error'));
    } finally {
      setExporting(false);
    }
  }

  const tabs = [['overview', 'Overview'], ['documents', 'Documents'], ['financial', 'Sales & finance'], ['printing', 'Printing']];
  const previous = problem ? null : previousRange(range);

  return (
    <>
      <section className="admin-panel">
        <div className="admin-panel-title">
          <div>
            <h2>Management dashboard</h2>
            <p>Figures come from the order records, so documents and sales stay countable after their files are deleted.</p>
          </div>
          <button type="button" className="admin-primary" onClick={exportExcel} disabled={loading || exporting || !data || Boolean(problem)}>
            {exporting ? 'Preparing Excel…' : 'Download Excel (.xlsx)'}
          </button>
        </div>

        <div className="admin-range">
          <div className="admin-chips" role="group" aria-label="Quick periods">
            {PRESETS.map((item) => (
              <button key={item.id} type="button" className={'admin-chip' + (preset === item.id ? ' active' : '')} onClick={() => choosePreset(item.id)}>{item.label}</button>
            ))}
          </div>
          <div className="admin-dates">
            <label>From<input type="date" value={range.from} max={todayKey()} onChange={(e) => changeDate('from', e.target.value)} /></label>
            <label>To<input type="date" value={range.to} max={todayKey()} onChange={(e) => changeDate('to', e.target.value)} /></label>
          </div>
        </div>
        {problem && <p className="mg-error" role="alert">{problem}</p>}

        <div className="mg-toolbar">
          <div className="mg-seg" role="group" aria-label="Chart detail">
            {['day', 'week', 'month'].map((item) => (
              <button key={item} type="button" className={granularity === item ? 'active' : ''} disabled={!allowed.includes(item)} onClick={() => setGranularity(item)}>{GRANULARITY_LABELS[item]}</button>
            ))}
          </div>
          {previous && <span className="mg-compare">Compared with {previous.from} to {previous.to} · Dar es Salaam time</span>}
        </div>
      </section>

      <nav className="admin-tabs" aria-label="Management sections">
        {tabs.map(([id, label]) => <button key={id} type="button" className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>)}
      </nav>

      {error && (
        <div className="mg-error" role="alert">
          <span>Could not load the management figures: {error}</span>
          <button type="button" className="admin-quiet" onClick={load}>Try again</button>
        </div>
      )}

      {loading && !data && !error && <div className="mg-skeletons" aria-busy="true" aria-label="Loading">{Array.from({ length: 8 }, (_, i) => <div key={i} className="mg-skeleton" />)}</div>}

      {data && (
        <div className={loading ? 'mg-busy' : undefined} aria-busy={loading}>
          {data.overview.current.unmapped_status_orders > 0 && (
            <p className="mg-warning">{fmtNum(data.overview.current.unmapped_status_orders)} {data.overview.current.unmapped_status_orders === 1 ? 'order has' : 'orders have'} a status that the dashboard does not recognise, so some totals may be incomplete.</p>
          )}
          {data.overview.current.total_orders === 0 && !loading && <p className="mg-note">No orders were placed in this period.</p>}
          {tab === 'overview' && <OverviewTab overview={data.overview} loadedRange={data.range} />}
          {tab === 'documents' && <DocumentsTab documents={data.documents} loadedRange={data.range} granularity={data.granularity} />}
          {tab === 'financial' && <FinancialTab sales={data.sales} loadedRange={data.range} granularity={data.granularity} />}
          {tab === 'printing' && <PrintingTab printing={data.printing} printingError={data.printingError} history={data.history} historyError={data.historyError} loadedRange={data.range} granularity={data.granularity} />}
        </div>
      )}
    </>
  );
}
