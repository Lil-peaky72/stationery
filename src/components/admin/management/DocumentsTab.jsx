import React, { useMemo } from 'react';
import { fillSeries, fmtNum } from '../../../lib/management.js';
import { BarChart, Kpi, Legend, SortableTable } from './ManagementWidgets.jsx';

const GRANULARITY_LABELS = { day: 'Daily', week: 'Weekly', month: 'Monthly' };

export default function DocumentsTab({ documents, loadedRange, granularity }) {
  const t = documents.totals;
  const series = useMemo(
    () => fillSeries(documents.series, loadedRange.from, loadedRange.to, granularity, { pdf: 0, doc: 0, docx: 0, other: 0, total: 0, printed: 0 }),
    [documents.series, loadedRange, granularity]
  );
  const segments = [
    { key: 'pdf', label: 'PDF', cls: 'seg-pdf' },
    { key: 'docx', label: 'DOCX', cls: 'seg-docx' },
    { key: 'doc', label: 'DOC', cls: 'seg-doc' },
    { key: 'other', label: 'Other', cls: 'seg-other' }
  ];
  const columns = [
    { key: 'doc_type', label: 'Type' },
    { key: 'uploaded', label: 'Uploaded', numeric: true, format: fmtNum },
    { key: 'printed', label: 'Printed', numeric: true, format: fmtNum },
    { key: 'pages', label: 'Pages', numeric: true, format: fmtNum },
    { key: 'copies_printed', label: 'Copies printed', numeric: true, format: fmtNum },
    { key: 'auto_deleted', label: 'Files auto-deleted', numeric: true, format: fmtNum }
  ];
  return (
    <>
      <div className="mg-kpis">
        <Kpi label="Documents uploaded" value={fmtNum(t.uploaded)} hint="PDF, DOC, DOCX and other types" />
        <Kpi label="Processed (printed)" value={fmtNum(t.printed)} hint="Documents on orders that have been printed" />
        <Kpi label="Pending documents" value={fmtNum(t.pending)} />
        <Kpi label="Failed document jobs" value={fmtNum(t.failed)} />
        <Kpi label="Files auto-deleted" value={fmtNum(t.auto_deleted)} hint="Removed after 48 hours; the order record stays" />
        <Kpi label="Pages received" value={fmtNum(t.pages_received)} hint="Pages in the uploaded documents" />
        <Kpi label="Pages printed" value={fmtNum(t.pages_printed)} hint="Pages × copies on printed orders" />
        <Kpi label="Copies printed" value={fmtNum(t.copies_printed)} />
      </div>

      <section className="admin-panel">
        <div className="admin-panel-title"><div><h2>Documents by type</h2><p>Counted from order records, so deleted files still count</p></div></div>
        <SortableTable rows={documents.by_type} columns={columns} initialSort={{ key: 'uploaded', dir: 'desc' }} emptyText="No documents were uploaded in this period." />
      </section>

      <section className="admin-panel">
        <div className="admin-panel-title"><div><h2>Documents uploaded ({GRANULARITY_LABELS[granularity].toLowerCase()})</h2><p>{loadedRange.from} to {loadedRange.to}</p></div></div>
        {t.uploaded === 0
          ? <p className="mg-empty">No documents were uploaded in this period.</p>
          : <><Legend segments={segments} /><BarChart series={series} segments={segments} counts format={fmtNum} ariaLabel={`Documents uploaded per ${granularity}, by type`} /></>}
      </section>

      {t.orders_unknown_pages > 0 && (
        <p className="mg-note">{fmtNum(t.orders_unknown_pages)} {t.orders_unknown_pages === 1 ? 'document has' : 'documents have'} no page count (for example some Word files), so page totals may be understated.</p>
      )}
    </>
  );
}
