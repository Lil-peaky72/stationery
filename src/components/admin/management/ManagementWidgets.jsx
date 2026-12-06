import React, { useMemo, useState } from 'react';
import { percentChange, shortNumber } from '../../../lib/management.js';

function Delta({ current, previous, goodWhen = 'up' }) {
  const change = percentChange(current, previous);
  if (change === null) return <em className="mg-delta flat">New: none before</em>;
  if (change === 0) return <em className="mg-delta flat">No change</em>;
  const up = change > 0;
  const tone = goodWhen === 'neutral' ? 'flat' : ((goodWhen === 'up') === up ? 'good' : 'bad');
  return <em className={'mg-delta ' + tone}>{up ? '▲' : '▼'} {Math.abs(change).toFixed(1)}%</em>;
}

export function Kpi({ label, value, hint, compare, tone }) {
  return (
    <div className={'mg-kpi' + (tone ? ' ' + tone : '')}>
      <small>{label}</small>
      <strong>{value}</strong>
      {compare && <><Delta current={compare.current} previous={compare.previous} goodWhen={compare.goodWhen} /><span className="mg-prev">Previous: {compare.format(compare.previous)}</span></>}
      {hint && <span className="mg-hint">{hint}</span>}
    </div>
  );
}

function niceCeil(max) {
  if (max <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const n = max / magnitude;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * magnitude;
}

export function Legend({ segments }) {
  return (
    <div className="mg-legend">
      {segments.map((segment) => <span key={segment.key}><i className={segment.cls} />{segment.label}</span>)}
    </div>
  );
}

// Stacked bar chart drawn with SVG. Each bar is one day, week or month.
export function BarChart({ series, segments, format, ariaLabel, counts = false }) {
  const width = 760;
  const height = 240;
  const pad = { top: 14, right: 12, bottom: 30, left: 46 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const totals = series.map((bucket) => segments.reduce((sum, segment) => sum + (Number(bucket[segment.key]) || 0), 0));
  const max = Math.max(...totals, 0);
  const niceMax = counts ? Math.max(4, Math.ceil(max / 4) * 4) : niceCeil(max);
  const step = innerW / Math.max(series.length, 1);
  const barW = Math.max(2, Math.min(34, step * 0.7));
  const labelEvery = Math.max(1, Math.ceil(series.length / 8));

  return (
    <svg className="admin-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel}>
      {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
        const y = pad.top + innerH - tick * innerH;
        return (
          <g key={tick}>
            <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} className="chart-grid" />
            <text x={pad.left - 8} y={y + 3} textAnchor="end" className="chart-axis">{shortNumber(tick * niceMax)}</text>
          </g>
        );
      })}
      {series.map((bucket, index) => {
        const x = pad.left + index * step + (step - barW) / 2;
        let offset = 0;
        const tooltip = [bucket.label, ...segments.map((segment) => `${segment.label}: ${format(Number(bucket[segment.key]) || 0)}`)].join('\n');
        return (
          <g key={bucket.key}>
            {segments.map((segment) => {
              const value = Number(bucket[segment.key]) || 0;
              const barH = (value / niceMax) * innerH;
              const y = pad.top + innerH - offset - barH;
              offset += barH;
              return barH > 0 ? <rect key={segment.key} x={x} y={y} width={barW} height={Math.max(barH, 1)} className={segment.cls} /> : null;
            })}
            <rect x={pad.left + index * step} y={pad.top} width={step} height={innerH} fill="transparent"><title>{tooltip}</title></rect>
            {index % labelEvery === 0 && <text x={x + barW / 2} y={height - 10} textAnchor="middle" className="chart-axis">{bucket.label}</text>}
          </g>
        );
      })}
    </svg>
  );
}

// A table whose columns can be sorted by clicking the heading.
export function SortableTable({ rows, columns, initialSort, highlightFirst = false, emptyText = 'Nothing to show for this period.' }) {
  const [sort, setSort] = useState(initialSort);
  const sorted = useMemo(() => {
    const direction = sort.dir === 'asc' ? 1 : -1;
    const column = columns.find((item) => item.key === sort.key);
    return [...rows].sort((a, b) => {
      if (column?.numeric) return (Number(a[sort.key]) - Number(b[sort.key])) * direction;
      return String(a[sort.key]).localeCompare(String(b[sort.key])) * direction;
    });
  }, [rows, columns, sort]);

  if (!rows.length) return <p className="mg-empty">{emptyText}</p>;
  const toggle = (key) => setSort((current) => (current.key === key ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));

  return (
    <div className="mg-table-wrap">
      <table className="mg-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} className={column.numeric ? 'num' : undefined} aria-sort={sort.key === column.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                <button type="button" onClick={() => toggle(column.key)}>
                  {column.label}{sort.key === column.key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, index) => (
            <tr key={row[columns[0].key]}>
              {columns.map((column, i) => (
                <td key={column.key} className={column.numeric ? 'num' : undefined}>
                  {column.format ? column.format(row[column.key], row) : row[column.key]}
                  {highlightFirst && i === 0 && index === 0 && sort.key === initialSort.key && sort.dir === 'desc' && <span className="mg-badge">Best</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
