import React from 'react';
import { ArrowRight, UploadCloud } from 'lucide-react';

export default function PrintCallout({ onPrint }) {
  return (
    <section className="print-cta section-wrap">
      <div className="cta-icon"><UploadCloud size={29} /></div>
      <div><div className="eyebrow">HAVE A DOCUMENT READY?</div><h2>Your assignment. <em>Our next job.</em></h2><p>Prepare your PDF or Word document and start a print request.</p></div>
      <button className="button button-white" onClick={onPrint}>Start a print order <ArrowRight size={17} /></button>
    </section>
  );
}
