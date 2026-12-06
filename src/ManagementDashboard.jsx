import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './lib/supabase.js';
import { formatTZS } from './lib/pricing.js';
import { fetchOrdersInRange } from './lib/analytics.js';
import {
  PRESETS, allowedGranularities, defaultGranularity, fmtNum, loadManagement,
  presetRange, previousRange, rangeProblem, todayKey
} from './lib/management.js';
import { downloadManagementWorkbook } from './lib/exportManagement.js';
import './management.css';
import DocumentsTab from './components/admin/management/DocumentsTab.jsx';
import FinancialTab from './components/admin/management/FinancialTab.jsx';
import PrintingTab from './components/admin/management/PrintingTab.jsx';
import { BarChart, Kpi, Legend, SortableTable } from './components/admin/management/ManagementWidgets.jsx';

const GRANULARITY_LABELS = { day: 'Daily', week: 'Weekly', month: 'Monthly' };

// ---------------------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------------------

// ---------------------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------------------

function OverviewTab({ overview, loadedRange }) {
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

// ---------------------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------------------

export default function ManagementDashboard({ notify }) {
  const [preset, setPreset] = useState('month30');
  const [range, setRange] = useState(() => presetRange('month30'));
  const [granularity, setGranularity] = useState(() => defaultGranularity(presetRange('month30')));
  const [tab, setTab] = useState('overview');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const latestRequest = useRef(0);

  const problem = useMemo(() => rangeProblem(range), [range]);
  const allowed = useMemo(() => (problem ? ['week', 'month'] : allowedGranularities(range)), [range, problem]);

  const applyRange = useCallback((next) => {
    setRange(next);
    if (!rangeProblem(next)) setGranularity(defaultGranularity(next));
  }, []);

  const load = useCallback(async () => {
    if (problem || !allowed.includes(granularity)) return;
    const requestId = latestRequest.current + 1;
    latestRequest.current = requestId;
    setLoading(true);
    setError('');
    try {
      const result = await loadManagement(supabase, range, granularity);
      if (requestId !== latestRequest.current) return;
      setData({ ...result, range: { ...range }, granularity });
    } catch (failure) {
      if (requestId !== latestRequest.current) return;
      setError(failure?.message || 'unknown error');
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, [range, granularity, problem, allowed]);

  useEffect(() => { load(); }, [load]);

  function choosePreset(id) {
    setPreset(id);
    applyRange(presetRange(id));
  }

  function changeDate(key, value) {
    setPreset('custom');
    applyRange({ ...range, [key]: value });
  }

  async function exportExcel() {
    if (!data) return;
    setExporting(true);
    try {
      const orders = await fetchOrdersInRange(supabase, data.range.from, data.range.to);
      await downloadManagementWorkbook({ ...data, orders });
    } catch (failure) {
      notify('Could not create the Excel file: ' + (failure?.message || 'unknown error'));
    } finally {
      setExporting(false);
    }
  }

  const tabs = [['overview', 'Overview'], ['documents', 'Documents'], ['financial', 'Sales & finance'], ['printing', 'Printing']];
  const previous = problem ? null : previousRange(range);

  return (
    <>
      <section className="admin-panel">
        <div className="admin-panel-title">
          <div>
            <h2>Management dashboard</h2>
            <p>Figures come from the order records, so documents and sales stay countable after their files are deleted.</p>
          </div>
          <button type="button" className="admin-primary" onClick={exportExcel} disabled={loading || exporting || !data || Boolean(problem)}>
            {exporting ? 'Preparing Excel…' : 'Download Excel (.xlsx)'}
          </button>
        </div>

        <div className="admin-range">
          <div className="admin-chips" role="group" aria-label="Quick periods">
            {PRESETS.map((item) => (
              <button key={item.id} type="button" className={'admin-chip' + (preset === item.id ? ' active' : '')} onClick={() => choosePreset(item.id)}>{item.label}</button>
            ))}
          </div>
          <div className="admin-dates">
            <label>From<input type="date" value={range.from} max={todayKey()} onChange={(e) => changeDate('from', e.target.value)} /></label>
            <label>To<input type="date" value={range.to} max={todayKey()} onChange={(e) => changeDate('to', e.target.value)} /></label>
          </div>
        </div>
        {problem && <p className="mg-error" role="alert">{problem}</p>}

        <div className="mg-toolbar">
          <div className="mg-seg" role="group" aria-label="Chart detail">
            {['day', 'week', 'month'].map((item) => (
              <button key={item} type="button" className={granularity === item ? 'active' : ''} disabled={!allowed.includes(item)} onClick={() => setGranularity(item)}>{GRANULARITY_LABELS[item]}</button>
            ))}
          </div>
          {previous && <span className="mg-compare">Compared with {previous.from} to {previous.to} · Dar es Salaam time</span>}
        </div>
      </section>

      <nav className="admin-tabs" aria-label="Management sections">
        {tabs.map(([id, label]) => <button key={id} type="button" className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>)}
      </nav>

      {error && (
        <div className="mg-error" role="alert">
          <span>Could not load the management figures: {error}</span>
          <button type="button" className="admin-quiet" onClick={load}>Try again</button>
        </div>
      )}

      {loading && !data && !error && <div className="mg-skeletons" aria-busy="true" aria-label="Loading">{Array.from({ length: 8 }, (_, i) => <div key={i} className="mg-skeleton" />)}</div>}

      {data && (
        <div className={loading ? 'mg-busy' : undefined} aria-busy={loading}>
          {data.overview.current.unmapped_status_orders > 0 && (
            <p className="mg-warning">{fmtNum(data.overview.current.unmapped_status_orders)} {data.overview.current.unmapped_status_orders === 1 ? 'order has' : 'orders have'} a status that the dashboard does not recognise, so some totals may be incomplete.</p>
          )}
          {data.overview.current.total_orders === 0 && !loading && <p className="mg-note">No orders were placed in this period.</p>}
          {tab === 'overview' && <OverviewTab overview={data.overview} loadedRange={data.range} />}
          {tab === 'documents' && <DocumentsTab documents={data.documents} loadedRange={data.range} granularity={data.granularity} />}
          {tab === 'financial' && <FinancialTab sales={data.sales} loadedRange={data.range} granularity={data.granularity} />}
          {tab === 'printing' && <PrintingTab printing={data.printing} printingError={data.printingError} history={data.history} historyError={data.historyError} loadedRange={data.range} granularity={data.granularity} />}
        </div>
      )}
    </>
  );
}
