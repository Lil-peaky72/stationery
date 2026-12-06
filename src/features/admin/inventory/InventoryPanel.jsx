import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../../lib/supabase.js';
import { formatTZS } from '../../orders/pricing.js';
import { dateKey, presetRange, rangeBounds, timeOfDay, todayKey } from '../sales/analytics.js';
import {
  ADD_REASONS, REMOVE_REASONS, STATUS_FILTERS, STATUS_LABELS, createProduct, describeError, emptyProductForm,
  filterProducts, kindLabel, loadAllMovements, loadMovements, loadStock, needsAttention, productToForm,
  hasShopFields, recordStock, summarizeStock, updateProduct, validateProduct, validateStockChange
} from './inventory.js';
import './inventory.css';

const fmt = (value) => Math.round(Number(value) || 0).toLocaleString('en-US');
const PERIODS = [['today', 'Today'], ['week', 'Last 7 days'], ['month30', 'Last 30 days'], ['thisMonth', 'This month'], ['lastMonth', 'Previous month']];

// ---------------------------------------------------------------------------------------
// Forms
// ---------------------------------------------------------------------------------------

function Field({ id, label, error, hint, children }) {
  return (
    <div className="iv-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? <small className="iv-error" id={id + '-msg'} role="alert">{error}</small> : hint ? <small id={id + '-msg'}>{hint}</small> : null}
    </div>
  );
}

function ProductForm({ product, shop, onSave, onCancel }) {
  const creating = !product;
  const [form, setForm] = useState(() => (product ? productToForm(product) : emptyProductForm()));
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const first = useRef(null);
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));

  useEffect(() => { first.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); first.current?.focus({ preventScroll: true }); }, []);

  async function submit(event) {
    event.preventDefault();
    const { errors: found, value } = validateProduct(form, { creating, shop });
    setErrors(found);
    setFailure('');
    if (!value) return;
    setSaving(true);
    try { await onSave(value); } catch (error) { setFailure(describeError(error).message); } finally { setSaving(false); }
  }

  const props = (key) => ({ id: 'iv-' + key, value: form[key], onChange: set(key), 'aria-invalid': errors[key] ? 'true' : undefined, 'aria-describedby': 'iv-' + key + '-msg' });
  return (
    <section className="admin-panel iv-form-panel" aria-label={creating ? 'Add product' : 'Edit product'}>
      <div className="admin-panel-title"><div><h2>{creating ? 'Add a product' : 'Edit ' + product.name}</h2><p>{creating ? 'Stock is added as a recorded movement, so enter any opening stock below.' : 'To change how many are in stock, use Add stock or Remove stock.'}</p></div></div>
      <form className="iv-form" onSubmit={submit} noValidate>
        <Field id="iv-name" label="Product name *" error={errors.name}><input ref={first} type="text" autoComplete="off" maxLength={120} {...props('name')} /></Field>
        <Field id="iv-sku" label="SKU or code" error={errors.sku} hint="Optional. Must be different for each product."><input type="text" autoComplete="off" maxLength={40} {...props('sku')} /></Field>
        <Field id="iv-category" label="Category" error={errors.category} hint="Optional, for example Writing or Paper."><input type="text" autoComplete="off" maxLength={60} {...props('category')} /></Field>
        <Field id="iv-unit" label="Unit" error={errors.unit} hint="For example piece, pack or ream."><input type="text" autoComplete="off" maxLength={20} {...props('unit')} /></Field>
        <Field id="iv-price" label="Selling price (TZS)" error={errors.price}><input type="text" inputMode="numeric" autoComplete="off" placeholder="0" {...props('price')} /></Field>
        <Field id="iv-lowStock" label="Low stock warning at" error={errors.lowStock} hint="Warn when this many or fewer are left. 0 switches the warning off."><input type="text" inputMode="numeric" autoComplete="off" {...props('lowStock')} /></Field>
        {shop && (
          <>
            <Field id="iv-imageUrl" label="Picture link" error={errors.imageUrl} hint="Shown in the shop. Paste a full link starting with https://"><input type="text" inputMode="url" autoComplete="off" maxLength={600} placeholder="https://" {...props('imageUrl')} /></Field>
            <Field id="iv-detail" label="Short description" error={errors.detail} hint="One line under the name in the shop."><input type="text" autoComplete="off" maxLength={200} {...props('detail')} /></Field>
            <Field id="iv-tag" label="Label on the picture" error={errors.tag} hint="For example Mini book. Optional."><input type="text" autoComplete="off" maxLength={40} {...props('tag')} /></Field>
            <Field id="iv-sortOrder" label="Order in the shop" error={errors.sortOrder} hint="Lower numbers show first."><input type="text" inputMode="numeric" autoComplete="off" {...props('sortOrder')} /></Field>
            <div className="iv-field iv-check">
              <label><input type="checkbox" checked={form.trackStock} onChange={set('trackStock')} /> Count stock for this product</label>
              <small>Switch on to get low and out-of-stock warnings. Orders still do not change stock automatically.</small>
            </div>
          </>
        )}
        {creating && <Field id="iv-openingQty" label="Opening stock" error={errors.openingQty} hint="How many you have now. Optional."><input type="text" inputMode="numeric" autoComplete="off" placeholder="0" {...props('openingQty')} /></Field>}
        {!creating && (
          <div className="iv-field iv-check">
            <label><input type="checkbox" checked={form.active} onChange={set('active')} /> Active</label>
            <small>{shop ? 'Inactive products disappear from the shop and cannot be ordered. Past orders and stock history are kept.' : 'Inactive products are hidden from the list and raise no warnings. Their history is kept.'}</small>
          </div>
        )}
        {failure && <p className="iv-banner iv-bad" role="alert">{failure}</p>}
        <div className="iv-actions">
          <button type="submit" className="admin-primary" disabled={saving}>{saving ? 'Saving…' : creating ? 'Add product' : 'Save changes'}</button>
          <button type="button" className="admin-quiet" onClick={onCancel} disabled={saving}>Cancel</button>
        </div>
      </form>
    </section>
  );
}

function StockForm({ product, initialDirection, onSave, onCancel }) {
  const [direction, setDirection] = useState(initialDirection);
  const [kind, setKind] = useState(initialDirection === 'add' ? ADD_REASONS[0] : REMOVE_REASONS[0]);
  const [quantity, setQuantity] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const first = useRef(null);
  const reasons = direction === 'add' ? ADD_REASONS : REMOVE_REASONS;

  useEffect(() => { first.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); first.current?.focus({ preventScroll: true }); }, []);

  function chooseDirection(next) {
    setDirection(next);
    setKind((next === 'add' ? ADD_REASONS : REMOVE_REASONS)[0]);
    setError('');
  }

  const checked = validateStockChange({ direction, kind, quantityText: quantity, current: product.quantity, note });
  const after = checked.change !== undefined ? product.quantity + checked.change : null;

  async function submit(event) {
    event.preventDefault();
    if (checked.error) { setError(checked.error); return; }
    setError('');
    setSaving(true);
    try { await onSave({ kind, change: checked.change, note: note.trim() }); } catch (failure) { setError(describeError(failure).message); } finally { setSaving(false); }
  }

  return (
    <section className="admin-panel iv-form-panel" aria-label="Record stock">
      <div className="admin-panel-title"><div><h2>Record stock for {product.name}</h2><p>{fmt(product.quantity)} {product.unit} in stock now. Each change is saved in the history and cannot be edited later.</p></div></div>
      <form className="iv-form" onSubmit={submit} noValidate>
        <div className="iv-field">
          <span className="iv-label" id="iv-dir-label">What happened</span>
          <div className="mg-seg iv-seg" role="group" aria-labelledby="iv-dir-label">
            <button type="button" className={direction === 'add' ? 'active' : ''} onClick={() => chooseDirection('add')}>Add stock</button>
            <button type="button" className={direction === 'remove' ? 'active' : ''} onClick={() => chooseDirection('remove')} disabled={product.quantity <= 0}>Remove stock</button>
          </div>
        </div>
        <Field id="iv-kind" label="Reason">
          <select id="iv-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            {reasons.map((id) => <option key={id} value={id}>{kindLabel(id)}</option>)}
          </select>
        </Field>
        <Field id="iv-qty" label={`How many ${product.unit}`} hint={direction === 'remove' ? `At most ${fmt(product.quantity)}.` : undefined}>
          <input ref={first} id="iv-qty" type="text" inputMode="numeric" autoComplete="off" value={quantity} onChange={(e) => { setQuantity(e.target.value); setError(''); }} aria-describedby="iv-qty-msg" />
        </Field>
        <Field id="iv-note" label="Note" hint="Optional, for example the supplier or delivery number.">
          <input id="iv-note" type="text" autoComplete="off" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {after !== null && <p className="iv-preview">In stock after this: <strong>{fmt(after)} {product.unit}</strong></p>}
        {error && <p className="iv-banner iv-bad" role="alert">{error}</p>}
        <div className="iv-actions">
          <button type="submit" className="admin-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          <button type="button" className="admin-quiet" onClick={onCancel} disabled={saving}>Cancel</button>
        </div>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------------------------
// Products table
// ---------------------------------------------------------------------------------------

function StatusBadge({ product }) {
  if (!product.active) return <span className="iv-badge inactive">Inactive</span>;
  return <span className={'iv-badge ' + product.stock_status}>{STATUS_LABELS[product.stock_status]}</span>;
}

const COLUMNS = [
  { key: 'name', label: 'Product' },
  { key: 'category', label: 'Category' },
  { key: 'price', label: 'Price', numeric: true },
  { key: 'quantity', label: 'In stock', numeric: true },
  { key: 'stock_status', label: 'Status' },
  { key: 'last_movement_at', label: 'Last movement' }
];
const SEVERITY = { out: 0, low: 1, ok: 2 };

function sortRows(rows, sort) {
  const direction = sort.dir === 'asc' ? 1 : -1;
  const column = COLUMNS.find((item) => item.key === sort.key);
  return [...rows].sort((a, b) => {
    let result;
    if (sort.key === 'stock_status') result = (SEVERITY[a.stock_status] ?? 3) - (SEVERITY[b.stock_status] ?? 3);
    else if (column?.numeric) result = (Number(a[sort.key]) || 0) - (Number(b[sort.key]) || 0);
    else if (sort.key === 'last_movement_at') {
      if (!a.last_movement_at || !b.last_movement_at) return !a.last_movement_at && !b.last_movement_at ? 0 : !a.last_movement_at ? 1 : -1;
      result = a.last_movement_at.localeCompare(b.last_movement_at);
    } else result = String(a[sort.key] || '').localeCompare(String(b[sort.key] || ''));
    return (result || a.name.localeCompare(b.name)) * (result ? direction : 1);
  });
}

function ProductTable({ rows, sort, onSort, onStock, onEdit, onHistory }) {
  return (
    <div className="iv-table-wrap">
      <table className="iv-table">
        <thead>
          <tr>
            {COLUMNS.map((column) => (
              <th key={column.key} className={column.numeric ? 'num' : undefined} aria-sort={sort.key === column.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                <button type="button" onClick={() => onSort(column.key)}>{column.label}{sort.key === column.key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</button>
              </th>
            ))}
            <th><span className="iv-sr">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((product) => (
            <tr key={product.id} className={product.active ? undefined : 'iv-inactive'}>
              <td data-label="Product"><strong>{product.name}</strong>{product.sku && <small>{product.sku}</small>}</td>
              <td data-label="Category">{product.category || '—'}</td>
              <td data-label="Price" className="num">{formatTZS(product.price)}</td>
              <td data-label="In stock" className="num"><strong>{fmt(product.quantity)}</strong> <small>{product.unit}</small></td>
              <td data-label="Status"><StatusBadge product={product} /></td>
              <td data-label="Last movement">{product.last_movement_at ? dateKey(product.last_movement_at) : '—'}</td>
              <td className="iv-row-actions">
                <button type="button" className="iv-link" onClick={() => onStock(product, 'add')} disabled={!product.active}>Add stock</button>
                <button type="button" className="iv-link" onClick={() => onStock(product, 'remove')} disabled={!product.active || product.quantity <= 0}>Remove stock</button>
                <button type="button" className="iv-link" onClick={() => onEdit(product)}>Edit</button>
                <button type="button" className="iv-link" onClick={() => onHistory(product)}>History</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------------------
// Movement history
// ---------------------------------------------------------------------------------------

function MovementHistory({ products, productId, setProductId, range, setRange, state, onRetry }) {
  const [preset, setPreset] = useState('month30');
  const choose = (id) => { setPreset(id); setRange(presetRange(id)); };
  const change = (key, value) => { setPreset('custom'); setRange({ ...range, [key]: value }); };
  const invalid = !range.from || !range.to || range.from > range.to;

  return (
    <section className="admin-panel" id="iv-history">
      <div className="admin-panel-title"><div><h2>Stock movement history</h2><p>Every recorded change, newest first. These records cannot be edited or deleted.</p></div></div>
      <div className="admin-range">
        <div className="admin-chips" role="group" aria-label="Quick periods">
          {PERIODS.map(([id, label]) => <button key={id} type="button" className={'admin-chip' + (preset === id ? ' active' : '')} onClick={() => choose(id)}>{label}</button>)}
        </div>
        <div className="admin-dates">
          <label>From<input type="date" value={range.from} max={todayKey()} onChange={(e) => change('from', e.target.value)} /></label>
          <label>To<input type="date" value={range.to} max={todayKey()} onChange={(e) => change('to', e.target.value)} /></label>
        </div>
      </div>
      <div className="iv-filter-row">
        <label className="iv-inline">Product
          <select value={productId} onChange={(e) => setProductId(e.target.value)}>
            <option value="">All products</option>
            {products.map((product) => <option key={product.id} value={product.id}>{product.name}{product.active ? '' : ' (inactive)'}</option>)}
          </select>
        </label>
      </div>
      {invalid && <p className="iv-banner iv-bad" role="alert">The start date must be on or before the end date.</p>}
      {!invalid && state.error && <p className="iv-banner iv-bad" role="alert">Could not load the history: {state.error} <button type="button" className="iv-link" onClick={onRetry}>Try again</button></p>}
      {!invalid && !state.error && state.loading && !state.rows && <div className="iv-skeleton" aria-busy="true" aria-label="Loading" />}
      {!invalid && !state.error && state.rows && state.rows.length === 0 && <p className="iv-empty">No stock was recorded in this period.</p>}
      {!invalid && !state.error && state.rows && state.rows.length > 0 && (
        <div className={'iv-table-wrap' + (state.loading ? ' iv-busy' : '')}>
          <table className="iv-table iv-moves">
            <thead><tr><th>Date</th><th>Product</th><th>Reason</th><th className="num">Change</th><th>Note</th></tr></thead>
            <tbody>
              {state.rows.map((move) => (
                <tr key={move.id}>
                  <td data-label="Date">{dateKey(move.created_at)} <small>{timeOfDay(move.created_at)}</small></td>
                  <td data-label="Product"><strong>{move.stationery_products?.name || 'Unknown product'}</strong></td>
                  <td data-label="Reason">{kindLabel(move.kind)}</td>
                  <td data-label="Change" className={'num ' + (move.quantity_change > 0 ? 'iv-up' : 'iv-down')}>{move.quantity_change > 0 ? '+' : '−'}{fmt(Math.abs(move.quantity_change))}</td>
                  <td data-label="Note">{move.note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!invalid && state.rows && state.total > state.rows.length && <p className="iv-note">Showing the latest {fmt(state.rows.length)} of {fmt(state.total)} movements. Narrow the dates or download the Excel file for all of them.</p>}
    </section>
  );
}

// ---------------------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------------------

export default function InventoryPanel({ notify }) {
  const [products, setProducts] = useState([]);
  const [load, setLoad] = useState({ state: 'loading', message: '' });
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState({ key: 'name', dir: 'asc' });
  const [panel, setPanel] = useState(null);
  const [range, setRange] = useState(() => presetRange('month30'));
  const [productId, setProductId] = useState('');
  const [moves, setMoves] = useState({ loading: true, rows: null, total: 0, error: '' });
  const [exporting, setExporting] = useState(false);
  const stockRequest = useRef(0);
  const moveRequest = useRef(0);

  const refreshStock = useCallback(async () => {
    const id = ++stockRequest.current;
    try {
      const rows = await loadStock(supabase);
      if (id !== stockRequest.current) return;
      setProducts(rows);
      setLoad({ state: 'ready', message: '' });
    } catch (error) {
      if (id !== stockRequest.current) return;
      const info = describeError(error);
      setLoad({ state: info.missing ? 'missing' : 'error', message: info.message });
    }
  }, []);

  const invalidRange = !range.from || !range.to || range.from > range.to;
  const refreshMoves = useCallback(async () => {
    if (invalidRange) return;
    const id = ++moveRequest.current;
    setMoves((current) => ({ ...current, loading: true, error: '' }));
    try {
      const { start, end } = rangeBounds(range.from, range.to);
      const result = await loadMovements(supabase, { start, end, productId });
      if (id !== moveRequest.current) return;
      setMoves({ loading: false, rows: result.rows, total: result.total, error: '' });
    } catch (error) {
      if (id !== moveRequest.current) return;
      setMoves((current) => ({ ...current, loading: false, error: describeError(error).message }));
    }
  }, [range, productId, invalidRange]);

  useEffect(() => { refreshStock(); }, [refreshStock]);
  useEffect(() => { if (load.state === 'ready') refreshMoves(); }, [load.state, refreshMoves]);

  const shopFields = useMemo(() => hasShopFields(products), [products]);
  const summary = useMemo(() => summarizeStock(products), [products]);
  const attention = useMemo(() => needsAttention(products), [products]);
  const visible = useMemo(() => sortRows(filterProducts(products, { search, status }), sort), [products, search, status, sort]);

  const toggleSort = (key) => setSort((current) => (current.key === key ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' || key === 'category' ? 'asc' : 'desc' }));

  async function saveProduct(value) {
    if (panel.type === 'edit') {
      await updateProduct(supabase, panel.product.id, value);
      notify(`Saved changes to ${value.name}.`);
    } else {
      const result = await createProduct(supabase, value);
      notify(result.openingFailed ? `${value.name} was added, but its opening stock was not recorded: ${result.openingFailed}` : `${value.name} was added.`);
    }
    setPanel(null);
    await Promise.all([refreshStock(), refreshMoves()]);
  }

  async function saveStock({ kind, change, note }) {
    const product = panel.product;
    const result = await recordStock(supabase, product.id, kind, change, note);
    notify(`${product.name}: ${fmt(result.quantity_before)} → ${fmt(result.quantity_after)} ${product.unit}.`);
    setPanel(null);
    await Promise.all([refreshStock(), refreshMoves()]);
  }

  function showHistory(product) {
    setProductId(product.id);
    window.setTimeout(() => document.getElementById('iv-history')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }

  async function exportExcel() {
    setExporting(true);
    try {
      const { start, end } = rangeBounds(range.from, range.to);
      const movements = await loadAllMovements(supabase, { start, end });
      const { downloadInventoryWorkbook } = await import('./exportInventory.js');
      await downloadInventoryWorkbook({ products, movements, range });
    } catch (error) {
      notify('Could not create the Excel file: ' + describeError(error).message);
    } finally {
      setExporting(false);
    }
  }

  if (load.state === 'loading') return <div className="iv-skeleton iv-tall" aria-busy="true" aria-label="Loading inventory" />;
  if (load.state === 'missing') return <section className="admin-panel"><p className="iv-banner iv-warn" role="alert">{load.message}</p></section>;
  if (load.state === 'error') return <section className="admin-panel"><p className="iv-banner iv-bad" role="alert">Could not load the inventory: {load.message} <button type="button" className="iv-link" onClick={refreshStock}>Try again</button></p></section>;

  const cards = [
    ['Products', fmt(summary.products), summary.inactive ? `${fmt(summary.inactive)} inactive` : 'Active products'],
    ['Units in stock', fmt(summary.units), 'Across active products'],
    ['Low stock', fmt(summary.low), 'At or below the warning level', summary.low > 0 ? 'warn' : ''],
    ['Out of stock', fmt(summary.out), 'Nothing left', summary.out > 0 ? 'bad' : '']
  ];

  return (
    <>
      <section className="admin-panel">
        <div className="admin-panel-title">
          <div><h2>Inventory</h2><p>Stock comes only from recorded movements. Orders do not change stock automatically.</p></div>
          <div className="iv-head-actions">
            <button type="button" className="admin-quiet" onClick={exportExcel} disabled={exporting || invalidRange}>{exporting ? 'Preparing Excel…' : 'Download Excel (.xlsx)'}</button>
            <button type="button" className="admin-primary" onClick={() => setPanel({ type: 'add' })}>Add product</button>
          </div>
        </div>
        <div className="iv-cards">
          {cards.map(([label, value, hint, tone]) => (
            <div key={label} className={'iv-card' + (tone ? ' ' + tone : '')}><small>{label}</small><strong>{value}</strong><span>{hint}</span></div>
          ))}
        </div>
        {attention.length > 0 && (
          <div className="iv-alert" role="status">
            <strong>{attention.length === 1 ? '1 product needs restocking' : `${attention.length} products need restocking`}</strong>
            <div className="iv-chips">
              {attention.map((product) => (
                <button key={product.id} type="button" className={'iv-chip ' + product.stock_status} onClick={() => setPanel({ type: 'stock', product, direction: 'add' })}>
                  {product.name}: {product.stock_status === 'out' ? 'out of stock' : `${fmt(product.quantity)} left`}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {panel?.type === 'add' && <ProductForm key="add" shop={shopFields} onSave={saveProduct} onCancel={() => setPanel(null)} />}
      {panel?.type === 'edit' && <ProductForm key={'edit' + panel.product.id} shop={shopFields} product={panel.product} onSave={saveProduct} onCancel={() => setPanel(null)} />}
      {panel?.type === 'stock' && <StockForm key={'stock' + panel.product.id + panel.direction} product={panel.product} initialDirection={panel.direction} onSave={saveStock} onCancel={() => setPanel(null)} />}

      <section className="admin-panel">
        <div className="iv-toolbar">
          <label className="iv-search"><span className="iv-sr">Search products</span>
            <input type="search" placeholder="Search by name, SKU or category" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <div className="admin-chips" role="group" aria-label="Filter by status">
            {STATUS_FILTERS.map((item) => <button key={item.id} type="button" className={'admin-chip' + (status === item.id ? ' active' : '')} onClick={() => setStatus(item.id)}>{item.label}</button>)}
          </div>
        </div>
        {products.length === 0
          ? <div className="iv-empty"><p>No products yet.</p><button type="button" className="admin-primary" onClick={() => setPanel({ type: 'add' })}>Add your first product</button></div>
          : visible.length === 0
            ? <p className="iv-empty">No products match.</p>
            : <ProductTable rows={visible} sort={sort} onSort={toggleSort} onStock={(product, direction) => setPanel({ type: 'stock', product, direction })} onEdit={(product) => setPanel({ type: 'edit', product })} onHistory={showHistory} />}
      </section>

      <MovementHistory products={products} productId={productId} setProductId={setProductId} range={range} setRange={setRange} state={moves} onRetry={refreshMoves} />
      <p className="iv-note">No purchase cost is recorded, so no stock value or profit is shown. Prices are selling prices in TZS.</p>
    </>
  );
}
