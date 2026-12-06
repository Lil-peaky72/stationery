import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../../lib/supabase.js';
import { dateKey, presetRange, rangeBounds, timeOfDay, todayKey } from '../sales/analytics.js';
import { SOURCE_NAMES, TYPES, loadActivity, loadAllActivity } from './audit.js';
import '../inventory/inventory.css';
import './audit.css';

const PERIODS = [['today', 'Today'], ['week', 'Last 7 days'], ['month30', 'Last 30 days'], ['thisMonth', 'This month'], ['lastMonth', 'Previous month']];
const SQL_HINT = { price: 'supabase/audit-price-changes.sql', order: 'supabase/print-status-history.sql', stock: 'supabase/inventory.sql' };

export default function AuditPanel() {
  const [range, setRange] = useState(() => presetRange('month30'));
  const [preset, setPreset] = useState('month30');
  const [type, setType] = useState('all');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const invalid = !range.from || !range.to || range.from > range.to;

  const load = useCallback(async () => {
    if (invalid) return;
    setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const { data: auth } = await supabase.auth.getUser();
      const { start, end } = rangeBounds(range.from, range.to);
      const data = await loadActivity(supabase, { start, end, currentId: auth?.user?.id });
      setState({ loading: false, data, error: '' });
    } catch (error) {
      setState((s) => ({ ...s, loading: false, error: error?.message || 'unknown error' }));
    }
  }, [range, invalid]);
  useEffect(() => { load(); }, [load]);

  const events = useMemo(() => (state.data ? state.data.events.filter((e) => type === 'all' || e.type === type) : []), [state.data, type]);
  async function exportExcel() {
    setExporting(true); setExportError('');
    try {
      const { data: auth } = await supabase.auth.getUser();
      const { start, end } = rangeBounds(range.from, range.to);
      const all = await loadAllActivity(supabase, { start, end, currentId: auth?.user?.id });
      const { downloadAuditWorkbook } = await import('./exportAudit.js');
      await downloadAuditWorkbook({ events: all.filter((e) => type === 'all' || e.type === type), range });
    } catch (error) { setExportError(error?.message || 'unknown error'); } finally { setExporting(false); }
  }
  const choose = (id) => { setPreset(id); setRange(presetRange(id)); };
  const change = (key, value) => { setPreset('custom'); setRange({ ...range, [key]: value }); };
  const sources = state.data?.sources;
  const missing = sources ? Object.entries(sources).filter(([, s]) => s.missing) : [];
  const failed = sources ? Object.entries(sources).filter(([, s]) => s.error) : [];

  return (
    <section className="admin-panel">
      <div className="admin-panel-title"><div><h2>Activity log</h2><p>Price changes, stock changes and order status changes in one list, newest first. Records are append-only.</p></div>
        <button type="button" className="admin-quiet" onClick={exportExcel} disabled={exporting || invalid}>{exporting ? 'Preparing Excel…' : 'Download Excel (.xlsx)'}</button></div>
      <div className="admin-range">
        <div className="admin-chips" role="group" aria-label="Quick periods">
          {PERIODS.map(([id, label]) => <button key={id} type="button" className={'admin-chip' + (preset === id ? ' active' : '')} onClick={() => choose(id)}>{label}</button>)}
        </div>
        <div className="admin-dates">
          <label>From<input type="date" value={range.from} max={todayKey()} onChange={(e) => change('from', e.target.value)} /></label>
          <label>To<input type="date" value={range.to} max={todayKey()} onChange={(e) => change('to', e.target.value)} /></label>
        </div>
      </div>
      <div className="admin-chips au-types" role="group" aria-label="Type of activity">
        {TYPES.map((t) => <button key={t.id} type="button" className={'admin-chip' + (type === t.id ? ' active' : '')} onClick={() => setType(t.id)}>{t.label}</button>)}
      </div>
      {exportError && <p className="iv-banner iv-bad" role="alert">Could not create the Excel file: {exportError}</p>}
      {invalid && <p className="iv-banner iv-bad" role="alert">The start date must be on or before the end date.</p>}
      {state.error && <p className="iv-banner iv-bad" role="alert">Could not load the activity: {state.error} <button type="button" className="iv-link" onClick={load}>Try again</button></p>}
      {failed.map(([key, s]) => <p key={key} className="iv-banner iv-bad" role="alert">{SOURCE_NAMES[key]} could not be loaded: {s.error}</p>)}
      {missing.map(([key]) => <p key={key} className="iv-banner iv-warn">{SOURCE_NAMES[key]} is not recorded yet. Run {SQL_HINT[key]} in the Supabase SQL editor to start.</p>)}
      {state.loading && !state.data && <div className="iv-skeleton" aria-busy="true" aria-label="Loading" />}
      {state.data && events.length === 0 && !state.loading && <p className="iv-empty">No activity in this period.</p>}
      {events.length > 0 && (
        <ul className={'au-list' + (state.loading ? ' iv-busy' : '')}>
          {events.map((e) => (
            <li key={e.key} className="au-item">
              <span className={'au-dot ' + e.type} aria-hidden="true" />
              <div className="au-main"><strong>{e.title}</strong><span>{e.detail}</span></div>
              <div className="au-meta"><span>{dateKey(e.at)} {timeOfDay(e.at)}</span><span>{e.by}</span></div>
            </li>
          ))}
        </ul>
      )}
      {state.data?.truncated && <p className="iv-note">Showing the latest 200 of each kind. Narrow the dates to see older entries.</p>}
      <p className="iv-note">Counting starts when each SQL file was run. Earlier changes are not known.</p>
    </section>
  );
}
