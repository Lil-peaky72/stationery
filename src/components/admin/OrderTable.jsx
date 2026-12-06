import React from 'react';
import { isPdfPath } from '../../lib/documents.js';
import { isCancellable } from '../../lib/duplicates.js';
import { formatTZS } from '../../lib/pricing.js';

const formatDate = (value) => new Date(value).toLocaleString('en-GB', {
  timeZone: 'Africa/Dar_es_Salaam', dateStyle: 'medium', timeStyle: 'short'
});

function itemsSummary(items) {
  if (!Array.isArray(items) || items.length === 0) return '';
  return items.map((item) => item.quantity + ' × ' + item.name).join(', ');
}

export default function OrderTable({
  visible,
  selected,
  onSelectionChange,
  busy,
  agentConnected,
  printer,
  statuses,
  printableStatuses,
  duplicates,
  onViewFile,
  onStatusChange,
  onCancelDuplicate,
  onPrint
}) {
  return (
    <>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr><th></th><th>Order</th><th>Customer</th><th>What they asked for</th><th>Document</th><th>Status</th><th>Action</th></tr>
          </thead>
          <tbody>
            {visible.map((order) => (
              <tr key={order.id}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={'Select ' + order.reference}
                    checked={selected.includes(order.id)}
                    disabled={order.status !== 'Pending' || !isPdfPath(order.file_path)}
                    onChange={(e) => onSelectionChange((current) => e.target.checked ? [...current, order.id] : current.filter((id) => id !== order.id))}
                  />
                </td>
                <td><b>{order.reference}</b><small>{order.order_type}</small><small>{formatDate(order.created_at)}</small></td>
                <td>
                  {order.customer_name}
                  <small><a href={'tel:' + order.phone}>{order.phone}</a></small>
                  {order.registration_number && <small>{order.registration_number}</small>}
                </td>
                <td className="admin-details">
                  {order.pages > 0 && <small>{order.pages} {order.pages === 1 ? 'page' : 'pages'} × {order.copies} {order.copies === 1 ? 'copy' : 'copies'}{order.order_type === 'Printing' ? ' · ' + order.colour_mode : ''}{order.add_binding ? ' · + binding' : ''}</small>}
                  {order.order_type === 'Binding & finishing' && <small>{order.copies} {order.copies === 1 ? 'document' : 'documents'} to bind</small>}
                  {order.file_path && order.pages == null && <small>{order.copies} × {order.paper_size} · {order.colour_mode}</small>}
                  {itemsSummary(order.items) && <small>{itemsSummary(order.items)}</small>}
                  {order.total_amount > 0 && <small>Total {formatTZS(order.total_amount)}</small>}
                  {order.details && <small className="admin-note">{order.details}</small>}
                  {!order.file_path && !itemsSummary(order.items) && !order.details && <span className="admin-muted">—</span>}
                </td>
                <td>
                  {order.file_path
                    ? <>{order.file_name || 'document'}<button className="admin-link" onClick={() => onViewFile(order)}>{isPdfPath(order.file_path) ? 'View PDF' : 'Open Word file'}</button></>
                    : order.file_deleted_at
                      ? <>{order.file_name || 'Document'}<small className="admin-muted">File auto-deleted after 48 hours</small><small>{formatDate(order.file_deleted_at)}</small></>
                      : <span className="admin-muted">No document attached</span>}
                </td>
                <td>
                  <select
                    className={'admin-status-select ' + String(order.status).toLowerCase().replace(/\s+/g, '-')}
                    value={order.status}
                    disabled={busy}
                    onChange={(e) => onStatusChange(order.id, e.target.value)}
                    aria-label={'Status for ' + order.reference}
                  >
                    {statuses.map((status) => <option key={status}>{status}</option>)}
                  </select>
                  {duplicates.get(order.id) && (
                    <span className="admin-dupe">
                      {duplicates.get(order.id).role === 'later' ? 'Possible duplicate of ' : 'May have a duplicate: '}{duplicates.get(order.id).other}
                      {duplicates.get(order.id).role === 'later' && isCancellable(order) && <button type="button" className="admin-link" disabled={busy} onClick={() => onCancelDuplicate(order)}>Cancel duplicate</button>}
                    </span>
                  )}
                </td>
                <td>
                  {isPdfPath(order.file_path) && printableStatuses.includes(order.status)
                    ? <button className="admin-link" disabled={busy || !agentConnected || !printer} onClick={() => onPrint(order)}>
                        {order.status === 'Printed' ? 'Reprint' : order.status === 'Failed' ? 'Retry' : 'Print'}
                      </button>
                    : <span className="admin-muted">—</span>}
                </td>
              </tr>
            ))}
            {!visible.length && <tr><td colSpan="7" className="admin-empty">No orders in this view.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="admin-help">Print all sends pending PDF orders one at a time. Failed jobs can be retried, and a job is claimed before printing so it cannot be sent twice.</p>
    </>
  );
}
