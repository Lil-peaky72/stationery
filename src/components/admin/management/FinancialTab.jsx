import React, { useMemo } from 'react';
import { formatTZS } from '../../../lib/pricing.js';
import { fillSeries, fmtNum } from '../../../lib/management.js';
import { BarChart, Kpi, Legend, SortableTable } from './ManagementWidgets.jsx';

const GRANULARITY_LABELS = { day: 'Daily', week: 'Weekly', month: 'Monthly' };

export default function FinancialTab({ sales, loadedRange, granularity }) {
  const t = sales.totals;
  const series = useMemo(
    () => fillSeries(sales.series, loadedRange.from, loadedRange.to, granularity, { orders_booked: 0, booked_sales: 0, completed_revenue: 0 })
      .map((bucket) => ({ ...bucket, open: Math.max(0, Number(bucket.booked_sales) - Number(bucket.completed_revenue)) })),
    [sales.series, loadedRange, granularity]
  );
  const segments = [
    { key: 'completed_revenue', label: 'Completed', cls: 'seg-dark' },
    { key: 'open', label: 'Not yet completed', cls: 'seg-light' }
  ];
  const money = (value) => formatTZS(value);
  const orders = (value) => fmtNum(value);
  const serviceColumns = [
    { key: 'service', label: 'Service' },
    { key: 'orders_booked', label: 'Orders', numeric: true, format: orders },
    { key: 'booked_sales', label: 'Booked sales', numeric: true, format: money },
    { key: 'completed_revenue', label: 'Completed revenue', numeric: true, format: money }
  ];
  const docColumns = [{ ...serviceColumns[0], key: 'doc_type', label: 'Document type' }, ...serviceColumns.slice(1)];
  const colourColumns = [
    { key: 'colour_mode', label: 'Colour' },
    { key: 'orders_booked', label: 'Orders', numeric: true, format: orders },
    { key: 'booked_sales', label: 'Booked sales', numeric: true, format: money }
  ];
  const paperColumns = [{ ...colourColumns[0], key: 'paper_size', label: 'Paper size' }, ...colourColumns.slice(1)];
  const quality = sales.data_quality || {};

  return (
    <>
      <div className="mg-kpis">
        <Kpi label="Completed revenue" value={formatTZS(t.completed_revenue)} hint={`${fmtNum(t.orders_completed)} completed ${t.orders_completed === 1 ? 'order' : 'orders'}`} />
        <Kpi label="Booked sales" value={formatTZS(t.booked_sales)} hint={`${fmtNum(t.orders_booked)} ${t.orders_booked === 1 ? 'order' : 'orders'}, excluding Cancelled and Failed`} />
        <Kpi label="Awaiting payment on delivery" value={formatTZS(t.awaiting_payment_on_delivery)} hint="Printed and Ready for collection" />
        <Kpi label="In progress" value={formatTZS(t.in_progress_value)} hint="Pending and Printing orders" />
        <Kpi label="Average order value" value={t.avg_booked_order_value === null ? 'n/a' : formatTZS(t.avg_booked_order_value)} hint="Booked orders" />
        <Kpi label="Average completed order" value={t.avg_completed_order_value === null ? 'n/a' : formatTZS(t.avg_completed_order_value)} hint="Completed orders only" />
        <Kpi label="Orders with binding" value={fmtNum(t.binding_orders)} />
      </div>

      <section className="admin-panel">
        <div className="admin-panel-title"><div><h2>Sales ({GRANULARITY_LABELS[granularity].toLowerCase()})</h2><p>Booked sales, with the completed part in the darker colour</p></div></div>
        {t.orders_booked === 0
          ? <p className="mg-empty">No sales in this period.</p>
          : <><Legend segments={segments} /><BarChart series={series} segments={segments} format={money} ariaLabel={`Sales per ${granularity}, highest ${formatTZS(Math.max(...series.map((b) => Number(b.booked_sales)), 0))}`} /></>}
      </section>

      <div className="admin-two-col">
        <section className="admin-panel">
          <div className="admin-panel-title"><div><h2>Revenue by service</h2><p>The best performing service is marked</p></div></div>
          <SortableTable rows={sales.by_service} columns={serviceColumns} initialSort={{ key: 'completed_revenue', dir: 'desc' }} highlightFirst emptyText="No orders in this period." />
        </section>
        <section className="admin-panel">
          <div className="admin-panel-title"><div><h2>Revenue by document type</h2><p>Orders without a file show as No document</p></div></div>
          <SortableTable rows={sales.by_doc_type} columns={docColumns} initialSort={{ key: 'completed_revenue', dir: 'desc' }} emptyText="No orders in this period." />
        </section>
      </div>

      <div className="admin-two-col">
        <section className="admin-panel">
          <div className="admin-panel-title"><div><h2>Colour or black and white</h2></div></div>
          <SortableTable rows={sales.by_colour_mode} columns={colourColumns} initialSort={{ key: 'booked_sales', dir: 'desc' }} emptyText="No orders in this period." />
        </section>
        <section className="admin-panel">
          <div className="admin-panel-title"><div><h2>Paper size</h2></div></div>
          <SortableTable rows={sales.by_paper_size} columns={paperColumns} initialSort={{ key: 'booked_sales', dir: 'desc' }} emptyText="No orders in this period." />
        </section>
      </div>

      {(quality.orders_missing_pages > 0 || quality.orders_unrecognised_type > 0) && (
        <p className="mg-warning">
          {quality.orders_missing_pages > 0 && `${fmtNum(quality.orders_missing_pages)} ${quality.orders_missing_pages === 1 ? 'order has' : 'orders have'} no page count, so ${quality.orders_missing_pages === 1 ? 'its' : 'their'} amount was not recalculated by the shop's pricing rules. `}
          {quality.orders_unrecognised_type > 0 && `${fmtNum(quality.orders_unrecognised_type)} ${quality.orders_unrecognised_type === 1 ? 'order has' : 'orders have'} a service that the pricing rules do not cover.`}
        </p>
      )}
      <p className="mg-note">
        Amounts are the order totals recorded by the system. Customers pay on delivery and no payment records are stored, so “awaiting payment” is based on order status.
        Profit is not shown because no cost data exists. The Sales analytics tab has the per-day sales chart and orders by status.
      </p>
    </>
  );
}
