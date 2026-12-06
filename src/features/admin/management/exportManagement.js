import { dateKey, timeOfDay } from '../sales/analytics.js';
import { bucketLabel, docTypeOf, fillSeries, percentChange, previousRange } from './management.js';

const NAVY = 'FF102B56';
const TEAL = 'FF23827E';
const GREY = 'FF718096';
const TZS_FORMAT = '#,##0';

// Excel has no time zones, so dates are written as the Dar es Salaam calendar date.
const excelDate = (key) => new Date(key + 'T00:00:00Z');

function styleHeader(row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  row.alignment = { vertical: 'middle', wrapText: true };
  row.height = 22;
}

// Adds a sheet with a header row, then one row per item. `columns` are [header, width, key, numFmt].
function addTable(workbook, name, columns, rows) {
  const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns.map(([header, width]) => ({ header, width }));
  styleHeader(sheet.getRow(1));
  rows.forEach((item, index) => {
    const row = sheet.getRow(index + 2);
    row.values = columns.map(([, , key]) => (typeof key === 'function' ? key(item) : item[key]));
    columns.forEach(([, , , numFmt], i) => { if (numFmt) row.getCell(i + 1).numFmt = numFmt; });
  });
  return sheet;
}

// Builds the management workbook. `ExcelJS` is passed in so the same code runs in the browser and in tests.
export function buildManagementWorkbook(ExcelJS, { range, granularity, overview, documents, sales, printing, history, orders }) {
  const { from, to } = range;
  const previous = previousRange(range);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Stationery';
  workbook.created = new Date();

  // --- Summary ---------------------------------------------------------------------------
  const sheet = workbook.addWorksheet('Summary', { views: [{ showGridLines: false }] });
  sheet.columns = [{ width: 42 }, { width: 20 }, { width: 20 }, { width: 14 }];
  sheet.mergeCells('A1:D1');
  sheet.getCell('A1').value = 'Stationery management report';
  sheet.getCell('A1').font = { size: 18, bold: true, color: { argb: NAVY } };
  sheet.getCell('A2').value = `Period: ${from} to ${to} (Dar es Salaam time). Compared with ${previous.from} to ${previous.to}.`;
  const notes = [
    'Booked sales = every order except Cancelled and Failed. Completed revenue = Completed orders only.',
    'Customers pay on delivery and no payment records are stored, so "Awaiting payment on delivery" is Printed plus Ready for collection orders.',
    'Order values are the totals recorded on each order. No cost data exists, so no profit is calculated.',
    'Orders are grouped by the date they were placed because no completion date is stored.'
  ];
  if (printing) {
    notes.push(history
      ? 'Printing dates are the last time an order was marked Printed. Retries and failed attempts are counted only from the day status tracking started.'
      : 'Printing dates are the last time an order was marked Printed. Retried jobs and past failures are not recorded, only the current status.');
  }
  notes.forEach((text, i) => {
    const cell = sheet.getCell(`A${3 + i}`);
    cell.value = text;
    cell.font = { italic: true, color: { argb: GREY } };
  });

  const cur = overview.current;
  const prev = overview.previous;
  const kpis = [
    ['Total orders', 'total_orders', '0'],
    ['Documents received', 'documents_received', '0'],
    ['Documents printed', 'documents_printed', '0'],
    ['Pending documents', 'pending_documents', '0'],
    ['Awaiting collection (Ready for collection)', 'awaiting_collection', '0'],
    ['Completed orders', 'completed_orders', '0'],
    ['Failed orders', 'failed_orders', '0'],
    ['Cancelled orders', 'cancelled_orders', '0'],
    ['Booked sales (TZS)', 'booked_sales', TZS_FORMAT],
    ['Completed revenue (TZS)', 'completed_revenue', TZS_FORMAT],
    ['Awaiting payment on delivery (TZS)', 'awaiting_payment_on_delivery', TZS_FORMAT]
  ];
  let rowIndex = 9;
  ['Measure', 'This period', 'Previous period', 'Change'].forEach((text, i) => { sheet.getRow(rowIndex).getCell(i + 1).value = text; });
  styleHeader(sheet.getRow(rowIndex));
  rowIndex += 1;
  for (const [label, key, format] of kpis) {
    const row = sheet.getRow(rowIndex++);
    row.getCell(1).value = label;
    row.getCell(1).font = { bold: true };
    row.getCell(2).value = Number(cur[key]) || 0;
    row.getCell(2).numFmt = format;
    row.getCell(3).value = Number(prev[key]) || 0;
    row.getCell(3).numFmt = format;
    const change = percentChange(cur[key], prev[key]);
    row.getCell(4).value = change === null ? 'n/a' : change / 100;
    if (change !== null) row.getCell(4).numFmt = '0.0%';
    row.getCell(4).alignment = { horizontal: 'right' };
  }
  rowIndex += 1;
  const extra = [
    ['Average booked order value (TZS)', sales.totals.avg_booked_order_value, TZS_FORMAT],
    ['Average completed order value (TZS)', sales.totals.avg_completed_order_value, TZS_FORMAT],
    ['In progress value: Pending and Printing (TZS)', sales.totals.in_progress_value, TZS_FORMAT],
    ['Pages received (documents)', documents.totals.pages_received, TZS_FORMAT],
    ['Pages printed (pages x copies)', documents.totals.pages_printed, TZS_FORMAT],
    ['Copies printed', documents.totals.copies_printed, TZS_FORMAT],
    ['Automatically deleted files', documents.totals.auto_deleted, '0'],
    ['Documents with unknown page count', documents.totals.orders_unknown_pages, '0']
  ];
  if (printing) {
    extra.push(
      ['Printing jobs received (orders with a document)', printing.totals.jobs_received, '0'],
      ['Printing jobs successfully printed', printing.totals.jobs_printed, '0'],
      ['Printing jobs still in Failed status', printing.totals.jobs_failed, '0'],
      ['Average hours from order to marked Printed', printing.turnaround.avg_hours, '0.0'],
      ['Median hours from order to marked Printed', printing.turnaround.median_hours, '0.0'],
      ['Jobs waiting to print when exported', printing.live.waiting, '0'],
      ['Jobs in Failed status when exported', printing.live.failed_now, '0']
    );
  }
  if (history) {
    extra.push(
      ['Print attempts (tracked)', history.print_attempts, '0'],
      ['Failed print attempts (tracked)', history.failed_attempts, '0'],
      ['Retries after failure (tracked)', history.retries_after_failure, '0'],
      ['Jobs that failed, then printed (tracked)', history.failed_then_printed, '0'],
      ['Reprints (tracked)', history.reprints, '0'],
      ['Retry tracking started', history.tracking_since ? dateKey(history.tracking_since) : 'n/a', '@']
    );
  }
  for (const [label, value, format] of extra) {
    const row = sheet.getRow(rowIndex++);
    row.getCell(1).value = label;
    row.getCell(1).font = { bold: true };
    row.getCell(2).value = value === null || value === undefined ? 'n/a' : typeof value === 'string' && Number.isNaN(Number(value)) ? value : Number(value);
    row.getCell(2).numFmt = format;
    row.getCell(2).alignment = { horizontal: 'left' };
  }

  // --- Revenue tables ---------------------------------------------------------------------
  addTable(workbook, 'Revenue by Service', [
    ['Service', 26, 'service'],
    ['Orders booked', 15, 'orders_booked', '0'],
    ['Orders completed', 17, 'orders_completed', '0'],
    ['Booked sales (TZS)', 18, (r) => Number(r.booked_sales), TZS_FORMAT],
    ['Completed revenue (TZS)', 22, (r) => Number(r.completed_revenue), TZS_FORMAT]
  ], sales.by_service);

  addTable(workbook, 'Revenue by Document Type', [
    ['Document type', 20, 'doc_type'],
    ['Orders booked', 15, 'orders_booked', '0'],
    ['Booked sales (TZS)', 18, (r) => Number(r.booked_sales), TZS_FORMAT],
    ['Completed revenue (TZS)', 22, (r) => Number(r.completed_revenue), TZS_FORMAT]
  ], sales.by_doc_type);

  const salesSeries = fillSeries(sales.series, from, to, granularity, { orders_booked: 0, booked_sales: 0, completed_revenue: 0 });
  addTable(workbook, 'Revenue by Period', [
    [granularity === 'day' ? 'Date' : granularity === 'week' ? 'Week starting' : 'Month', 16, (r) => (granularity === 'month' ? bucketLabel(r.key, 'month') : excelDate(r.key)), granularity === 'month' ? null : 'yyyy-mm-dd'],
    ['Orders booked', 15, (r) => Number(r.orders_booked), '0'],
    ['Booked sales (TZS)', 18, (r) => Number(r.booked_sales), TZS_FORMAT],
    ['Completed revenue (TZS)', 22, (r) => Number(r.completed_revenue), TZS_FORMAT]
  ], salesSeries);

  // --- Documents ---------------------------------------------------------------------------
  addTable(workbook, 'Documents by Type', [
    ['Document type', 18, 'doc_type'],
    ['Uploaded', 12, 'uploaded', '0'],
    ['Printed', 12, 'printed', '0'],
    ['Pages received', 16, 'pages', TZS_FORMAT],
    ['Copies printed', 16, 'copies_printed', TZS_FORMAT],
    ['Files auto-deleted', 18, 'auto_deleted', '0']
  ], documents.by_type);

  const docSeries = fillSeries(documents.series, from, to, granularity, { pdf: 0, doc: 0, docx: 0, other: 0, total: 0, printed: 0 });
  addTable(workbook, 'Documents by Period', [
    [granularity === 'day' ? 'Date' : granularity === 'week' ? 'Week starting' : 'Month', 16, (r) => (granularity === 'month' ? bucketLabel(r.key, 'month') : excelDate(r.key)), granularity === 'month' ? null : 'yyyy-mm-dd'],
    ['PDF', 10, 'pdf', '0'],
    ['DOC', 10, 'doc', '0'],
    ['DOCX', 10, 'docx', '0'],
    ['Other', 10, 'other', '0'],
    ['Total uploaded', 16, 'total', '0'],
    ['Printed', 12, 'printed', '0']
  ], docSeries);

  if (printing) {
    const printSeries = fillSeries(printing.series, from, to, granularity, { jobs: 0, pages: 0, copies: 0 });
    addTable(workbook, 'Printing by Period', [
      [granularity === 'day' ? 'Date printed' : granularity === 'week' ? 'Week starting' : 'Month', 16, (r) => (granularity === 'month' ? bucketLabel(r.key, 'month') : excelDate(r.key)), granularity === 'month' ? null : 'yyyy-mm-dd'],
      ['Jobs printed', 14, (r) => Number(r.jobs), '0'],
      ['Pages printed (pages x copies)', 28, (r) => Number(r.pages), TZS_FORMAT],
      ['Copies printed', 15, (r) => Number(r.copies), TZS_FORMAT]
    ], printSeries);
  }

  // --- Orders (customer names and phone numbers are left out of management reports) -------
  const ordersSheet = addTable(workbook, 'Orders', [
    ['Order reference', 18, 'reference'],
    ['Date placed', 13, (o) => excelDate(dateKey(o.created_at)), 'yyyy-mm-dd'],
    ['Time', 8, (o) => timeOfDay(o.created_at)],
    ['Service', 20, 'order_type'],
    ['Status', 20, 'status'],
    ['Document type', 14, (o) => docTypeOf(o) || ''],
    ['Pages', 8, (o) => Number(o.pages) || null],
    ['Copies', 8, (o) => Number(o.copies) || null],
    ['Colour', 14, (o) => o.colour_mode || ''],
    ['Paper', 9, (o) => o.paper_size || ''],
    ['Binding added', 13, (o) => (o.add_binding ? 'Yes' : 'No')],
    ['Order value (TZS)', 18, (o) => Number(o.total_amount || 0), TZS_FORMAT],
    ['Printed on', 13, (o) => (o.printed_at ? excelDate(dateKey(o.printed_at)) : ''), 'yyyy-mm-dd'],
    ['File auto-deleted on', 19, (o) => (o.file_deleted_at ? excelDate(dateKey(o.file_deleted_at)) : ''), 'yyyy-mm-dd']
  ], orders);
  if (orders.length > 0) ordersSheet.autoFilter = { from: 'A1', to: `N${orders.length + 1}` };

  return workbook;
}

export function managementFileName(from, to) {
  return from === to ? `stationery-management_${from}.xlsx` : `stationery-management_${from}_to_${to}.xlsx`;
}

// Builds the workbook and downloads it. Excel support is loaded only when the button is pressed.
export async function downloadManagementWorkbook(report) {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = buildManagementWorkbook(ExcelJS, report);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = managementFileName(report.range.from, report.range.to);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
