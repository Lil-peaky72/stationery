import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './lib/supabase.js';
import { presetRange, rangeBounds } from './lib/analytics.js';
import {
  STATUS_FILTERS, createProduct, describeError, filterProducts, loadAllMovements, loadMovements, loadStock,
  needsAttention, hasShopFields, recordStock, summarizeStock, updateProduct
} from './lib/inventory.js';
import './inventory.css';
import { ProductForm, StockForm } from './components/inventory/ProductForms.jsx';
import { ProductTable, sortRows } from './components/inventory/ProductTable.jsx';
import MovementHistory from './components/inventory/MovementHistory.jsx';

const fmt = (value) => Math.round(Number(value) || 0).toLocaleString('en-US');
const PERIODS = [['today', 'Today'], ['week', 'Last 7 days'], ['month30', 'Last 30 days'], ['thisMonth', 'This month'], ['lastMonth', 'Previous month']];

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
      const { downloadInventoryWorkbook } = await import('./lib/exportInventory.js');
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
