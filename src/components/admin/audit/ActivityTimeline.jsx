import React from 'react';
import { dateKey, timeOfDay } from '../../../lib/analytics.js';

export default function ActivityTimeline({ events, loading }) {
  return (
    <ul className={'au-list' + (loading ? ' iv-busy' : '')}>
      {events.map((event) => (
        <li key={event.key} className="au-item">
          <span className={'au-dot ' + event.type} aria-hidden="true" />
          <div className="au-main"><strong>{event.title}</strong><span>{event.detail}</span></div>
          <div className="au-meta"><span>{dateKey(event.at)} {timeOfDay(event.at)}</span><span>{event.by}</span></div>
        </li>
      ))}
    </ul>
  );
}
