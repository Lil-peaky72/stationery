import React from 'react';
import { formatTZS } from '../../../lib/pricing.js';

function shortMoney(value) {
  if (value >= 1000000) return (value / 1000000).toFixed(value >= 10000000 ? 0 : 1).replace(/\\.0$/, '') + 'M';
  if (value >= 1000) return (value / 1000).toFixed(value >= 10000 ? 0 : 1).replace(/\\.0$/, '') + 'k';
  return String(Math.round(value));
}

// A simple bar chart drawn with SVG: one bar per day (or month for long periods).
export default function SalesChart({ series, granularity }) {
  const width = 760;
  const height = 240;
  const pad = { top: 14, right: 12, bottom: 30, left: 46 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(...series.map((bucket) => bucket.revenue), 0);
  const niceMax = max === 0 ? 1000 : Math.ceil(max / 1000) * 1000;
  const step = innerW / Math.max(series.length, 1);
  const barW = Math.max(2, Math.min(34, step * 0.7));
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const labelEvery = Math.max(1, Math.ceil(series.length / 8));

  return (
    <svg className="admin-chart" viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label={`Sales per ${granularity === 'day' ? 'day' : 'month'}, highest ${formatTZS(max)}`}>
      {ticks.map((tick) => {
        const y = pad.top + innerH - tick * innerH;
        return (
          <g key={tick}>
            <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} className="chart-grid" />
            <text x={pad.left - 8} y={y + 3} textAnchor="end" className="chart-axis">{shortMoney(tick * niceMax)}</text>
          </g>
        );
      })}
      {series.map((bucket, index) => {
        const barH = (bucket.revenue / niceMax) * innerH;
        const x = pad.left + index * step + (step - barW) / 2;
        return (
          <g key={bucket.key}>
            <rect x={x} y={pad.top + innerH - barH} width={barW} height={Math.max(barH, bucket.revenue > 0 ? 1 : 0)} rx="2" className="chart-bar">
              <title>{`${bucket.label}: ${formatTZS(bucket.revenue)} from ${bucket.orders} ${bucket.orders === 1 ? 'order' : 'orders'}`}</title>
            </rect>
            {index % labelEvery === 0 && (
              <text x={x + barW / 2} y={height - 10} textAnchor="middle" className="chart-axis">{bucket.label}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
