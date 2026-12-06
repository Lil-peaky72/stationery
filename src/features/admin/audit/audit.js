// Activity log: one list built from three separate records. Each source is optional, because the matching
// SQL file may not have been run yet. Nothing here writes to the database.
import { kindLabel } from '../inventory/inventory.js';

export const TYPES = [
  { id: 'all', label: 'All' },
  { id: 'price', label: 'Price changes' },
  { id: 'stock', label: 'Stock' },
  { id: 'order', label: 'Order status' }
];
export const SOURCE_NAMES = { price: 'Price changes', stock: 'Stock', order: 'Order status' };
const LIMIT = 200;

const isMissing = (error) => ['PGRST205', 'PGRST202', '42P01'].includes(error?.code) || /could not find the table/i.test(error?.message || '');

// Short, stable label for an admin id. Names are not available, so the last 4 characters identify the person.
export function whoLabel(id, currentId) {
  if (!id) return 'System';
  if (currentId && id === currentId) return 'You';
  return 'Admin ' + String(id).replace(/-/g, '').slice(-4);
}

export function describePrice(row) {
  const name = row.label || row.price_key;
  return { title: `${name}: price changed`, detail: `TZS ${fmt(row.old_price)} → TZS ${fmt(row.new_price)}` };
}
export function describeStock(row) {
  const name = row.stationery_products?.name || 'Unknown product';
  const c = Number(row.quantity_change);
  return { title: `${name}: ${kindLabel(row.kind)}`, detail: `${c > 0 ? '+' : '−'}${fmt(Math.abs(c))}${row.note ? ' · ' + row.note : ''}` };
}
export function describeOrder(row) {
  const ref = row.orders?.reference || 'an order';
  return { title: `Order ${ref}`, detail: `${row.from_status || 'New'} → ${row.to_status}` };
}
const fmt = (v) => Math.round(Number(v) || 0).toLocaleString('en-US');

export function mergeEvents({ price = [], stock = [], order = [] }, currentId) {
  const events = [
    ...price.map((r) => ({ key: 'p' + r.id, type: 'price', at: r.changed_at, by: whoLabel(r.changed_by, currentId), ...describePrice(r) })),
    ...stock.map((r) => ({ key: 's' + r.id, type: 'stock', at: r.created_at, by: whoLabel(r.created_by, currentId), ...describeStock(r) })),
    ...order.map((r) => ({ key: 'o' + r.id, type: 'order', at: r.changed_at, by: whoLabel(r.changed_by, currentId), ...describeOrder(r) }))
  ];
  return events.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.key < b.key ? 1 : -1));
}

async function fetchSource(run) {
  const { data, error, count } = await run();
  if (error) return isMissing(error) ? { missing: true, rows: [], total: 0 } : { error: error.message || 'unknown error', rows: [], total: 0 };
  return { rows: data || [], total: count ?? (data || []).length };
}

// start and end are ISO timestamps. Returns per-source results plus the merged list.
export async function loadActivity(client, { start, end, currentId }) {
  const range = (q, col) => q.gte(col, start).lt(col, end).order(col, { ascending: false }).range(0, LIMIT - 1);
  const [price, stock, order] = await Promise.all([
    fetchSource(() => range(client.from('stationery_price_log').select('id, price_key, label, old_price, new_price, changed_by, changed_at', { count: 'exact' }), 'changed_at')),
    fetchSource(() => range(client.from('stationery_stock_movements').select('id, quantity_change, kind, note, created_by, created_at, stationery_products(name)', { count: 'exact' }), 'created_at')),
    fetchSource(() => range(client.from('stationery_order_status_log').select('id, from_status, to_status, changed_by, changed_at, orders(reference)', { count: 'exact' }), 'changed_at'))
  ]);
  const sources = { price, stock, order };
  return {
    sources,
    events: mergeEvents({ price: price.rows, stock: stock.rows, order: order.rows }, currentId),
    truncated: Object.values(sources).some((s) => s.total > s.rows.length)
  };
}

// Every entry in the range (no 200 limit), for the Excel file. Sources whose SQL has not been run are skipped.
async function pageAll(build, col) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().order(col, { ascending: true }).order('id', { ascending: true }).range(from, from + 999);
    if (error) return isMissing(error) ? [] : (() => { throw error; })();
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

export async function loadAllActivity(client, { start, end, currentId }) {
  const [price, stock, order] = await Promise.all([
    pageAll(() => client.from('stationery_price_log').select('id, price_key, label, old_price, new_price, changed_by, changed_at').gte('changed_at', start).lt('changed_at', end), 'changed_at'),
    pageAll(() => client.from('stationery_stock_movements').select('id, quantity_change, kind, note, created_by, created_at, stationery_products(name)').gte('created_at', start).lt('created_at', end), 'created_at'),
    pageAll(() => client.from('stationery_order_status_log').select('id, from_status, to_status, changed_by, changed_at, orders(reference)').gte('changed_at', start).lt('changed_at', end), 'changed_at')
  ]);
  return mergeEvents({ price, stock, order }, currentId);
}
