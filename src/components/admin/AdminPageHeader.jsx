import React from 'react';

const TABS = [
  { id: 'orders', label: 'Orders & printing' },
  { id: 'analytics', label: 'Sales analytics' },
  { id: 'management', label: 'Management' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'activity', label: 'Activity log' }
];

export default function AdminPageHeader({ tab, onTabChange, onRefresh }) {
  return (
    <>
      <div className="admin-heading">
        <div>
          <p className="admin-kicker">SHOP OPERATIONS</p>
          <h1>Orders and printing</h1>
          <p>Review every order, update its status, and send student PDFs to a printer connected to this Windows computer.</p>
        </div>
        {tab === 'orders' && <button className="admin-quiet" onClick={onRefresh}>Refresh queue ↻</button>}
      </div>

      <nav className="admin-tabs" aria-label="Admin sections">
        {TABS.map(({ id, label }) => (
          <button key={id} type="button" className={tab === id ? 'active' : ''} onClick={() => onTabChange(id)}>{label}</button>
        ))}
      </nav>
    </>
  );
}
