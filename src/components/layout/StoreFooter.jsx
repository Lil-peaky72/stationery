import React from 'react';
import { ArrowRight } from 'lucide-react';

export default function StoreFooter({ onSupport }) {
  return (
          <footer className="footer">
            <div className="section-wrap footer-inner"><div className="brand footer-brand"><span className="brand-mark"><img src="https://journals.udom.ac.tz/public/site/logo_udom.png" alt="University of Dodoma official logo" /></span><span>stationery<span className="brand-dot">.</span><small>PRINT · BIND · SUPPLY</small></span></div><p>Helping students get their best work out into the world.</p><div className="footer-bottom"><span>© 2026 Stationery. Built for students.</span><button onClick={() => onSupport()}>Need help? Contact support <ArrowRight size={14} /></button></div></div>
          </footer>
  );
}
