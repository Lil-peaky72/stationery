// Inventory helpers for the admin Inventory tab. Pure functions plus thin data calls that take the Supabase client,
// so the rules can be tested without a browser.
//
// Stock is never stored as an editable number: a product's quantity is the sum of its recorded movements,
// and movements are written only by the database function stationery_record_stock().

export const MAX_QUANTITY = 1000000;
export const MAX_PRICE = 100000000;

// Reasons for a stock change. sign: +1 adds stock, -1 removes it, 0 can go either way (stock count corrections).
export const KINDS = {
  opening: { label: 'Opening stock', sign: 1 },
  restock: { label: 'Stock received', sign: 1 },
  return_in: { label: 'Customer return', sign: 1 },
  sale: { label: 'Sold', sign: -1 },
  damaged: { label: 'Damaged or expired', sign: -1 },
  lost: { label: 'Lost or missing', sign: -1 },
  correction: { label: 'Stock count correction', sign: 0 }
};
export const ADD_REASONS = ['restock', 'opening', 'return_in', 'correction'];
export const REMOVE_REASONS = ['sale', 'damaged', 'lost', 'correction'];
export const kindLabel = (kind) => KINDS[kind]?.label || kind;

export const STATUS_LABELS = { out: 'Out of stock', low: 'Low stock', ok: 'In stock' };
export const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'ok', label: 'In stock' },
  { id: 'low', label: 'Low stock' },
  { id: 'out', label: 'Out of stock' },
  { id: 'inactive', label: 'Inactive' }
];

// "1,250" or "40" to a whole number. Anything else (blank, decimals, minus signs, letters) gives NaN.
export function parseWholeNumber(text) {
  const clean = String(text ?? '').trim().replace(/,/g, '');
  if (!/^\d+$/.test(clean)) return NaN;
  const number = Number(clean);
  return Number.isSafeInteger(number) ? number : NaN;
}

// --- forms ---------------------------------------------------------------------------------

export const emptyProductForm = () => ({ name: '', sku: '', category: '', unit: 'piece', price: '', lowStock: '5', openingQty: '', active: true, imageUrl: '', detail: '', tag: '', sortOrder: '0', trackStock: true });

// True once supabase/product-catalogue.sql has been run (the stock list then carries the shop columns).
export const hasShopFields = (rows) => Array.isArray(rows) && rows.length > 0 && 'track_stock' in rows[0];

export function productToForm(product) {
  return {
    name: product.name || '',
    sku: product.sku || '',
    category: product.category || '',
    unit: product.unit || 'piece',
    price: String(product.price ?? 0),
    lowStock: String(product.low_stock_level ?? 0),
    openingQty: '',
    active: product.active !== false,
    imageUrl: product.image_url || '',
    detail: product.detail || '',
    tag: product.tag || '',
    sortOrder: String(product.sort_order ?? 0),
    trackStock: product.track_stock !== false
  };
}

// Returns { errors, value }. value is ready to send to the database when errors is empty.
export function validateProduct(form, { creating, shop = false }) {
  const errors = {};
  const name = String(form.name || '').trim();
  const sku = String(form.sku || '').trim();
  const category = String(form.category || '').trim();
  const unit = String(form.unit || '').trim() || 'piece';

  if (!name) errors.name = 'Enter the product name.';
  else if (name.length > 120) errors.name = 'The name can have at most 120 characters.';
  if (sku.length > 40) errors.sku = 'The SKU can have at most 40 characters.';
  if (category.length > 60) errors.category = 'The category can have at most 60 characters.';
  if (unit.length > 20) errors.unit = 'The unit can have at most 20 characters.';

  const price = String(form.price ?? '').trim() === '' ? 0 : parseWholeNumber(form.price);
  if (Number.isNaN(price) || price > MAX_PRICE) errors.price = 'Enter the price in whole shillings, for example 500.';

  const lowStock = String(form.lowStock ?? '').trim() === '' ? 0 : parseWholeNumber(form.lowStock);
  if (Number.isNaN(lowStock) || lowStock > MAX_QUANTITY) errors.lowStock = 'Enter a whole number. Use 0 to switch the low stock warning off.';

  let openingQty = 0;
  if (creating && String(form.openingQty ?? '').trim() !== '') {
    openingQty = parseWholeNumber(form.openingQty);
    if (Number.isNaN(openingQty) || openingQty < 1 || openingQty > MAX_QUANTITY) errors.openingQty = 'Enter a whole number of 1 or more, or leave it empty.';
  }

  const value = { name, sku: sku || null, category: category || null, unit, price, low_stock_level: lowStock, active: form.active !== false, openingQty };

  if (shop) {
    const imageUrl = String(form.imageUrl || '').trim();
    const detail = String(form.detail || '').trim();
    const tag = String(form.tag || '').trim();
    const sortText = String(form.sortOrder ?? '').trim();
    const sortOrder = sortText === '' ? 0 : parseWholeNumber(sortText);
    if (imageUrl && (imageUrl.length > 600 || !/^(https:\/\/|\/)\S+$/.test(imageUrl))) errors.imageUrl = 'Paste a full picture link starting with https://';
    if (detail.length > 200) errors.detail = 'The description can have at most 200 characters.';
    if (tag.length > 40) errors.tag = 'The label can have at most 40 characters.';
    if (Number.isNaN(sortOrder) || sortOrder > 100000) errors.sortOrder = 'Enter a whole number. Lower numbers show first.';
    Object.assign(value, { image_url: imageUrl || null, detail: detail || null, tag: tag || null, sort_order: sortOrder, track_stock: form.trackStock !== false });
  }

  if (Object.keys(errors).length) return { errors, value: null };
  return { errors, value };
}

// direction is 'add' or 'remove'. current is the quantity in stock now.
// Returns { error } or { change } where change is the signed quantity to record.
export function validateStockChange({ direction, kind, quantityText, current, note }) {
  const quantity = parseWholeNumber(quantityText);
  if (Number.isNaN(quantity) || quantity < 1) return { error: 'Enter the quantity as a whole number of 1 or more.' };
  if (quantity > MAX_QUANTITY) return { error: 'That quantity is too large.' };
  const allowed = direction === 'add' ? ADD_REASONS : REMOVE_REASONS;
  if (!allowed.includes(kind)) return { error: 'Choose a reason.' };
  if (String(note || '').length > 300) return { error: 'The note can have at most 300 characters.' };
  if (direction === 'remove' && quantity > current) return { error: `Only ${current} in stock, so ${quantity} cannot be removed.` };
  return { change: direction === 'add' ? quantity : -quantity };
}

// Turns a database error into plain words. `missing` means the inventory SQL has not been run yet.
export function describeError(error) {
  const code = error?.code;
  const message = error?.message || 'unknown error';
  if (['PGRST205', 'PGRST202', '42P01', '42883'].includes(code) || /could not find the (table|function)/i.test(message)) {
    return { missing: true, message: 'Inventory is not installed yet. Run supabase/inventory.sql in the Supabase SQL editor, then reload.' };
  }
  if (code === '23505') return { missing: false, message: 'A product with that name or SKU already exists.' };
  if (code === '42501') return { missing: false, message: 'You do not have permission to do that.' };
  if (/not enough stock/i.test(message)) return { missing: false, message };
  if (code === '22023' || code === 'P0002') return { missing: false, message };
  return { missing: false, message };
}

// --- list ------------------------------------------------------------------------------------

export function filterProducts(rows, { search = '', status = 'all' } = {}) {
  const needle = search.trim().toLowerCase();
  return rows.filter((row) => {
    if (status === 'inactive') { if (row.active) return false; }
    else {
      if (!row.active) return false;
      if (status !== 'all' && row.stock_status !== status) return false;
    }
    if (!needle) return true;
    return [row.name, row.sku, row.category].some((value) => String(value || '').toLowerCase().includes(needle));
  });
}

// Active products only: an inactive product is retired, so it never raises a stock warning.
export function summarizeStock(rows) {
  const active = rows.filter((row) => row.active);
  return {
    products: active.length,
    inactive: rows.length - active.length,
    low: active.filter((row) => row.stock_status === 'low').length,
    out: active.filter((row) => row.stock_status === 'out').length,
    units: active.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0)
  };
}

export const needsAttention = (rows) => rows.filter((row) => row.active && row.stock_status !== 'ok')
  .sort((a, b) => (a.stock_status === b.stock_status ? a.name.localeCompare(b.name) : a.stock_status === 'out' ? -1 : 1));

// --- data -------------------------------------------------------------------------------------

const MOVEMENT_COLUMNS = 'id, product_id, quantity_change, kind, note, created_at, stationery_products(name, unit)';

export async function loadStock(client) {
  const { data, error } = await client.from('stationery_product_stock').select('*').order('name', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function recordStock(client, productId, kind, change, note) {
  const { data, error } = await client.rpc('stationery_record_stock', { p_product_id: productId, p_kind: kind, p_change: change, p_note: note || null });
  if (error) throw error;
  return data;
}

// Adds the product, then records its opening stock as a movement (never as a number on the product).
// If only the opening stock fails, the product still exists and the result says so.
export async function createProduct(client, value) {
  const { openingQty, ...fields } = value;
  const { data, error } = await client.from('stationery_products').insert(fields).select().single();
  if (error) throw error;
  if (openingQty > 0) {
    try {
      await recordStock(client, data.id, 'opening', openingQty, 'Opening stock');
    } catch (failure) {
      return { product: data, openingFailed: describeError(failure).message };
    }
  }
  return { product: data, openingFailed: '' };
}

export async function updateProduct(client, id, value) {
  const { openingQty, ...fields } = value; // eslint-disable-line no-unused-vars
  const { error } = await client.from('stationery_products').update(fields).eq('id', id);
  if (error) throw error;
}

// start and end are ISO timestamps (see rangeBounds in analytics.js). Newest first.
export async function loadMovements(client, { start, end, productId = '', limit = 200 }) {
  let query = client.from('stationery_stock_movements').select(MOVEMENT_COLUMNS, { count: 'exact' })
    .gte('created_at', start).lt('created_at', end);
  if (productId) query = query.eq('product_id', productId);
  const { data, error, count } = await query.order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, limit - 1);
  if (error) throw error;
  return { rows: data || [], total: count ?? (data || []).length };
}

// Every movement in the range, fetched in blocks of 1000 because the API returns at most that many at once.
export async function loadAllMovements(client, { start, end, productId = '' }) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    let query = client.from('stationery_stock_movements').select(MOVEMENT_COLUMNS)
      .gte('created_at', start).lt('created_at', end);
    if (productId) query = query.eq('product_id', productId);
    const { data, error } = await query.order('created_at', { ascending: true }).order('id', { ascending: true }).range(from, from + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return rows;
}
