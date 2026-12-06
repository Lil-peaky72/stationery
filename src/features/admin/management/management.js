// Helpers for the Management dashboard. Pure functions only (no Supabase import), so they are easy to test.
// Dates are read in Dar es Salaam time (UTC+3, no daylight saving), the same as the Sales analytics tab.

import { addDays, daysBetween, dayLabel, monthLabel, presetRange, rangeBounds, todayKey } from '../sales/analytics.js';

export { presetRange, todayKey, rangeBounds };

export const PRESETS = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'Last 7 days' },
  { id: 'month30', label: 'Last 30 days' },
  { id: 'thisMonth', label: 'This month' },
  { id: 'lastMonth', label: 'Previous month' },
  { id: 'thisYear', label: 'This year' }
];

export const MAX_RANGE_DAYS = 800;

export function rangeProblem({ from, to }) {
  if (!from || !to) return 'Choose both dates.';
  if (from > to) return 'The start date must be before the end date.';
  if (daysBetween(from, to) > MAX_RANGE_DAYS) return 'Please choose a period of about two years or less.';
  return '';
}

// The period of equal length that ends the day before `from`. The database compares against the same period.
export function previousRange({ from, to }) {
  const length = daysBetween(from, to) + 1;
  const prevTo = addDays(from, -1);
  return { from: addDays(prevTo, -(length - 1)), to: prevTo };
}

// --- chart buckets ---------------------------------------------------------------------

const mondayOf = (key) => addDays(key, -((new Date(key + 'T12:00:00Z').getUTCDay() + 6) % 7));
const firstOfMonth = (key) => key.slice(0, 7) + '-01';
const nextMonth = (key) => new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 1)).toISOString().slice(0, 10);

export function defaultGranularity(range) {
  const span = daysBetween(range.from, range.to) + 1;
  if (span <= 31) return 'day';
  if (span <= 180) return 'week';
  return 'month';
}

// Keeps charts readable: daily bars only for up to about three months, weekly up to two years.
export function allowedGranularities(range) {
  const span = daysBetween(range.from, range.to) + 1;
  const allowed = [];
  if (span <= 92) allowed.push('day');
  allowed.push('week', 'month');
  return allowed;
}

export function bucketKeys(from, to, granularity) {
  const keys = [];
  if (granularity === 'day') {
    for (let key = from; key <= to; key = addDays(key, 1)) keys.push(key);
  } else if (granularity === 'week') {
    for (let key = mondayOf(from); key <= to; key = addDays(key, 7)) keys.push(key);
  } else {
    for (let key = firstOfMonth(from); key <= to; key = nextMonth(key)) keys.push(key);
  }
  return keys;
}

export function bucketLabel(key, granularity) {
  if (granularity === 'month') return monthLabel(key);
  if (granularity === 'week') return 'Wk ' + dayLabel(key);
  return dayLabel(key);
}

// The database leaves out days with no orders. This adds them back as zeros so charts have no gaps.
export function fillSeries(series, from, to, granularity, zero) {
  const byKey = new Map((series || []).map((row) => [row.bucket, row]));
  return bucketKeys(from, to, granularity).map((key) => ({
    key,
    label: bucketLabel(key, granularity),
    ...zero,
    ...(byKey.get(key) || {})
  }));
}

// --- numbers ---------------------------------------------------------------------------

// Percentage change against the previous period. null means "no previous figure to compare with".
export function percentChange(current, previous) {
  const now = Number(current) || 0;
  const before = Number(previous) || 0;
  if (before === 0) return now === 0 ? 0 : null;
  return ((now - before) / before) * 100;
}

export const fmtNum = (value) => Math.round(Number(value) || 0).toLocaleString('en-US');

export function shortNumber(value) {
  const n = Number(value) || 0;
  if (n >= 1000000) return (n / 1000000).toFixed(n >= 10000000 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k';
  return String(Math.round(n * 100) / 100);
}

// --- documents -------------------------------------------------------------------------

// Same rules as the database function mgmt_doc_type, used for the Excel Orders sheet.
export function docTypeOf(order) {
  const name = order.file_name ?? order.file_path ?? null;
  const mime = order.mime_type ?? null;
  if (name === null && mime === null) return null;
  const lowerName = String(name || '').toLowerCase();
  const lowerMime = String(mime || '').toLowerCase();
  if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) return 'PDF';
  if (lowerMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || lowerName.endsWith('.docx')) return 'DOCX';
  if (lowerMime === 'application/msword' || lowerName.endsWith('.doc')) return 'DOC';
  return 'Other';
}

// --- loading ---------------------------------------------------------------------------

async function call(client, fn, args) {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw error;
  return data;
}

// "12 minutes", "5 hours", "3 days": how long ago something happened.
export function ageLabel(iso, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return minutes + (minutes === 1 ? ' minute' : ' minutes');
  const hours = Math.round(minutes / 60);
  if (hours < 48) return hours + (hours === 1 ? ' hour' : ' hours');
  const days = Math.round(hours / 24);
  return days + ' days';
}

// A length of time given in hours, as people say it.
export function durationLabel(hours) {
  if (hours === null || hours === undefined) return 'n/a';
  const h = Number(hours);
  if (h < 1) return Math.round(h * 60) + ' min';
  if (h < 48) return (Math.round(h * 10) / 10) + ' h';
  return (Math.round((h / 24) * 10) / 10) + ' days';
}

// The printing report is a separate database function, so the other tabs keep working if it is not installed yet.
function printingProblem(failure) {
  const missing = failure?.code === 'PGRST202' || failure?.code === '42883' || /could not find the function/i.test(failure?.message || '');
  return missing
    ? 'The printing report is not installed yet. Run supabase/management-printing.sql in the Supabase SQL editor, then reload.'
    : failure?.message || 'unknown error';
}

const isMissingFunction = (failure) =>
  failure?.code === 'PGRST202' || failure?.code === '42883' || /could not find the function/i.test(failure?.message || '');

// Retry tracking is optional: until supabase/print-status-history.sql is run, the function does not exist and
// the Printing tab simply says retries are not recorded.
function historyOutcome(failure) {
  return isMissingFunction(failure)
    ? { data: null, missing: true, error: '' }
    : { data: null, missing: false, error: failure?.message || 'unknown error' };
}

// Loads the overview, document, sales and printing figures for a date range with the signed-in admin's session.
export async function loadManagement(client, range, granularity) {
  const { start, end } = rangeBounds(range.from, range.to);
  const [overview, documents, sales, printing, history] = await Promise.all([
    call(client, 'mgmt_overview', { p_from: start, p_to: end }),
    call(client, 'mgmt_document_stats', { p_from: start, p_to: end, p_granularity: granularity }),
    call(client, 'mgmt_sales_report', { p_from: start, p_to: end, p_granularity: granularity }),
    call(client, 'mgmt_printing_report', { p_from: start, p_to: end, p_granularity: granularity })
      .then((data) => ({ data, error: '' }))
      .catch((failure) => ({ data: null, error: printingProblem(failure) })),
    call(client, 'mgmt_print_history', { p_from: start, p_to: end })
      .then((data) => ({ data, missing: false, error: '' }))
      .catch(historyOutcome)
  ]);
  return {
    overview, documents, sales,
    printing: printing.data, printingError: printing.error,
    history: history.data, historyMissing: history.missing, historyError: history.error
  };
}
