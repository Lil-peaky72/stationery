import React from 'react';

export default function OrderStats({ documentCounts, pendingCount, orders }) {
  const printed = orders.filter((order) => order.status === 'Printed').length;
  const failed = orders.filter((order) => order.status === 'Failed').length;

  const items = [
    ['Pending documents', documentCounts.pending],
    ['All documents (PDF + Word)', documentCounts.all],
    ['PDF jobs ready to print', pendingCount],
    ['All orders', documentCounts.orders],
    ['Printed', printed],
    ['Failed', failed]
  ];

  return (
    <div className="admin-stats">
      {items.map(([label, value]) => (
        <div key={label}><small>{label}</small><strong>{value}</strong></div>
      ))}
    </div>
  );
}
