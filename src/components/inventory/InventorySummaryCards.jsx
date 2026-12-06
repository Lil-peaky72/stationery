import React from 'react';

export default function InventorySummaryCards({ cards }) {
  return (
    <div className="iv-cards">
      {cards.map(([label, value, hint, tone]) => (
        <div key={label} className={'iv-card' + (tone ? ' ' + tone : '')}>
          <small>{label}</small>
          <strong>{value}</strong>
          <span>{hint}</span>
        </div>
      ))}
    </div>
  );
}
