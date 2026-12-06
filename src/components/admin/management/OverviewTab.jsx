import React from 'react';
import { formatTZS } from '../../../lib/pricing.js';
import { fmtNum, previousRange } from '../../../lib/management.js';
import { Kpi } from './ManagementWidgets.jsx';

export default function OverviewTab({ overview, loadedRange }) {
  const cur = overview.current;
  const prev = overview.previous;
  const count = (key, label, goodWhen) => ({ label, value: fmtNum(cur[key]), compare: { current: cur[key], previous: prev[key], goodWhen, format: fmtNum } });
  const money = (key, label, goodWhen, hint) => ({ label, value: formatTZS(cur[key]), hint, compare: { current: cur[key], previous: prev[key], goodWhen, format: formatTZS } });
  const cards = [
    count('total_orders', 'Total orders', 'up'),
    count('documents_received', 'Documents received', 'up'),
    count('documents_printed', 'Documents printed', 'up'),
    count('pending_documents', 'Pending documents', 'neutral'),
    count('awaiting_collection', 'Awaiting collection', 'neutral'),
    count('completed_orders', 'Completed orders', 'up'),
    count('failed_orders', 'Failed orders', 'down'),
    count('cancelled_orders', 'Cancelled orders', 'down'),
    money('completed_revenue', 'Completed revenue', 'up', 'Orders with status Completed'),
    money('booked_sales', 'Booked sales', 'up', 'All orders except Cancelled and Failed'),
    money('awaiting_payment_on_delivery', 'Awaiting payment on delivery', 'neutral', 'Printed and Ready for collection orders')
  ];
  const previous = previousRange(loadedRange);
  return (
    <>
      <div className="mg-kpis">{cards.map((card) => <Kpi key={card.label} {...card} />)}</div>
      <p className="mg-note">
        Changes compare {loadedRange.from} to {loadedRange.to} with the previous {loadedRange.from === loadedRange.to ? 'day' : 'period of the same length'} ({previous.from} to {previous.to}).
        Orders are grouped by the date they were placed, because no completion date is stored.
        Customers pay on delivery and no payment records exist, so unpaid amounts come from order status, not from recorded payments.
      </p>
    </>
  );
}
