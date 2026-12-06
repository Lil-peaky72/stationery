import React from 'react';
import { ArrowRight, BookOpen, ClipboardList, FileText, Printer } from 'lucide-react';
import { formatTZS } from '../../lib/pricing.js';

const services = [
  { icon: Printer, title: 'Document printing', type: 'Printing', text: 'Clear black & white or colour prints for notes, reports and coursework.' },
  { icon: FileText, title: 'Photocopying', type: 'Photocopying', text: 'Sharp, reliable copies for class materials and important documents.' },
  { icon: ClipboardList, title: 'University forms', type: 'University form', text: 'Registration, clearance and other university forms printed neatly and ready to submit.' },
  { icon: BookOpen, title: 'Binding & finishing', type: 'Binding & finishing', text: 'Neat spiral, comb and premium finishes for assignments and projects.' }
];

function serviceRate(type, prices) {
  if (type === 'Printing') return `${formatTZS(prices.print_bw)} black & white · ${formatTZS(prices.print_colour)} colour, per page`;
  if (type === 'Photocopying') return `${formatTZS(prices.copy)} per page`;
  if (type === 'University form') return `${formatTZS(prices.form_page)} per page`;
  if (type === 'Binding & finishing') return `${formatTZS(prices.binding)} per document`;
  return '';
}

export default function ServicesSection({ prices, onRequest }) {
  return (
    <section className="section-wrap services-section" id="services">
      <div className="section-heading">
        <div><div className="eyebrow">WHAT WE CAN DO FOR YOU</div><h2>Print work. <em>Less worry.</em></h2></div>
        <p>All the essentials for your academic journey, brought together in one simple place.</p>
      </div>
      <div className="service-grid">
        {services.map(({ icon: Icon, title, type, text }, index) => (
          <article className="service-card" key={title}>
            <div className="service-icon">{<Icon size={23} />}</div>
            <span className="service-number">0{index + 1}</span>
            <h3>{title}</h3><p>{text}</p>
            <p className="service-rate">{serviceRate(type, prices)}</p>
            <button className="text-link" onClick={() => onRequest(type)}>Request service <ArrowRight size={15} /></button>
          </article>
        ))}
      </div>
    </section>
  );
}
