import React from 'react';
import { FileText, Printer, RotateCcw } from 'lucide-react';

export default function DocumentStudioHeader({ onReset, onGenerate }) {
  return (
<div className="document-studio-heading">
        <div>
          <div className="eyebrow">STUDENT DOCUMENT WORKSPACE</div>
          <h2>Create your assignment. <em>Print it perfectly.</em></h2>
          <p>Complete and preview the official UDOM cover page on A4 paper. Upload your assignment separately when placing a print order.</p>
        </div>
        <div className="document-actions">
          <button className="button button-light" onClick={reset}><RotateCcw size={16}/> Reset</button>
          <button className="button button-light" onClick={generateCoverPdf}><FileText size={16}/> Use cover for print order</button><button className="button button-primary" onClick={() => window.print()}><Printer size={16}/> Print / Save cover PDF</button>
        </div>
      </div>
  );
}
