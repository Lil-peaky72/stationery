import React from 'react';
import { formatTZS } from '../../lib/pricing.js';
import { dateKey } from '../../lib/analytics.js';
import { STATUS_LABELS } from '../../lib/inventory.js';

const fmt = (value) => Math.round(Number(value) || 0).toLocaleString('en-US');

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

export { ProductTable, sortRows };
