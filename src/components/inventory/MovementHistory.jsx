import React, { useState } from 'react';
import { dateKey, presetRange, timeOfDay, todayKey } from '../../lib/analytics.js';
import { kindLabel } from '../../lib/inventory.js';

const fmt = (value) => Math.round(Number(value) || 0).toLocaleString('en-US');
const PERIODS = [['today', 'Today'], ['week', 'Last 7 days'], ['month30', 'Last 30 days'], ['thisMonth', 'This month'], ['lastMonth', 'Previous month']];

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

export default MovementHistory;
