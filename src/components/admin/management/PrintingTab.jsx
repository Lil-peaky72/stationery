import React, { useMemo } from 'react';
import { dateKey } from '../../../lib/analytics.js';
import { ageLabel, durationLabel, fillSeries, fmtNum } from '../../../lib/management.js';
import { BarChart, Kpi, SortableTable } from './ManagementWidgets.jsx';

export default function PrintingTab({ printing, printingError, history, historyError, loadedRange, granularity }) {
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
