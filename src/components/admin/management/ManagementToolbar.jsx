import React from 'react';
import { PRESETS, todayKey } from '../../../lib/management.js';

const GRANULARITY_LABELS = { day: 'Daily', week: 'Weekly', month: 'Monthly' };

export default function ManagementToolbar({
  preset,
  range,
  granularity,
  allowed,
  problem,
  previous,
  loading,
  exporting,
  hasData,
  onExport,
  onChoosePreset,
  onChangeDate,
  onGranularityChange
}) {
  return (
    <section className="admin-panel">
      <div className="admin-panel-title">
        <div>
          <h2>Management dashboard</h2>
          <p>Figures come from the order records, so documents and sales stay countable after their files are deleted.</p>
        </div>
        <button type="button" className="admin-primary" onClick={onExport} disabled={loading || exporting || !hasData || Boolean(problem)}>
          {exporting ? 'Preparing Excel…' : 'Download Excel (.xlsx)'}
        </button>
      </div>

      <div className="admin-range">
        <div className="admin-chips" role="group" aria-label="Quick periods">
          {PRESETS.map((item) => (
            <button key={item.id} type="button" className={'admin-chip' + (preset === item.id ? ' active' : '')} onClick={() => onChoosePreset(item.id)}>{item.label}</button>
          ))}
        </div>
        <div className="admin-dates">
          <label>From<input type="date" value={range.from} max={todayKey()} onChange={(e) => onChangeDate('from', e.target.value)} /></label>
          <label>To<input type="date" value={range.to} max={todayKey()} onChange={(e) => onChangeDate('to', e.target.value)} /></label>
        </div>
      </div>
      {problem && <p className="mg-error" role="alert">{problem}</p>}

      <div className="mg-toolbar">
        <div className="mg-seg" role="group" aria-label="Chart detail">
          {['day', 'week', 'month'].map((item) => (
            <button key={item} type="button" className={granularity === item ? 'active' : ''} disabled={!allowed.includes(item)} onClick={() => onGranularityChange(item)}>{GRANULARITY_LABELS[item]}</button>
          ))}
        </div>
        {previous && <span className="mg-compare">Compared with {previous.from} to {previous.to} · Dar es Salaam time</span>}
      </div>
    </section>
  );
}
