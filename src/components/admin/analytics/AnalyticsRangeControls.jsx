import React from 'react';

export default function AnalyticsRangeControls({ presets, preset, range, today, onChoosePreset, onChangeDate }) {
  return (
    <div className="admin-range">
      <div className="admin-chips" role="group" aria-label="Quick periods">
        {presets.map((item) => (
          <button key={item.id} type="button" className={'admin-chip' + (preset === item.id ? ' active' : '')} onClick={() => onChoosePreset(item.id)}>{item.label}</button>
        ))}
      </div>
      <div className="admin-dates">
        <label>From<input type="date" value={range.from} max={today} onChange={(event) => onChangeDate('from', event.target.value)} /></label>
        <label>To<input type="date" value={range.to} max={today} onChange={(event) => onChangeDate('to', event.target.value)} /></label>
      </div>
    </div>
  );
}
