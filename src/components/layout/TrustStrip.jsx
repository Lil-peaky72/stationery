import React from 'react';
import { ShieldCheck, Clock3, Headphones } from 'lucide-react';

export default function TrustStrip() {
  return (
            <section className="trust-strip">
              <div><ShieldCheck size={19} /><span>Careful document handling</span></div>
              <div><Clock3 size={19} /><span>Convenient order tracking</span></div>
              <div><Headphones size={19} /><span>Friendly student support</span></div>
            </section>
  );
}
