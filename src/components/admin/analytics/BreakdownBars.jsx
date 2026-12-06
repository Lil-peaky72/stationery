import React from 'react';

export default function BreakdownBars({ rows, valueKey, format, emptyText }) {
  const max = Math.max(...rows.map((row) => row[valueKey]), 0);
  if (!rows.length) return <p className="admin-muted">{emptyText}</p>;
  return (
    <div className="admin-breakdown">
      {rows.map((row) => (
        <div className="admin-breakdown-row" key={row.name}>
          <div className="admin-breakdown-top"><span>{row.name}</span><b>{format(row)}</b></div>
          <div className="admin-breakdown-track"><div style={{ width: (max ? (row[valueKey] / max) * 100 : 0) + '%' }} /></div>
        </div>
      ))}
    </div>
  );
}
