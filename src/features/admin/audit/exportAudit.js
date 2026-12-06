import { dateKey, timeOfDay } from '../sales/analytics.js';
import { SOURCE_NAMES } from './audit.js';

const NAVY = 'FF102B56';
const excelDate = (key) => new Date(key + 'T00:00:00Z');

// One sheet with every logged change in the chosen dates, oldest first so it reads like a ledger.
export function buildAuditWorkbook(ExcelJS, { events, range }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Stationery';
  workbook.created = new Date();
  const sheet = workbook.addWorksheet('Activity Log', { views: [{ state: 'frozen', ySplit: 1 }] });
  const columns = [['Date', 13], ['Time', 8], ['Type', 16], ['What happened', 44], ['Detail', 40], ['By', 16]];
  sheet.columns = columns.map(([header, width]) => ({ header, width }));
  const head = sheet.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  head.height = 22;
  const ordered = [...events].reverse();
  ordered.forEach((e, i) => {
    const row = sheet.getRow(i + 2);
    row.values = [excelDate(dateKey(e.at)), timeOfDay(e.at), SOURCE_NAMES[e.type] || e.type, e.title, e.detail, e.by];
    row.getCell(1).numFmt = 'yyyy-mm-dd';
  });
  if (ordered.length) sheet.autoFilter = { from: 'A1', to: { row: ordered.length + 1, column: columns.length } };

  const info = workbook.addWorksheet('About');
  info.columns = [{ width: 110 }];
  ['Stationery activity log', `Entries from ${range.from} to ${range.to} (Dar es Salaam time).`,
    'Counting starts when each log was installed. Earlier changes are not known.',
    'Admins are shown by the last 4 characters of their ID, because names are not stored.'
  ].forEach((t, i) => { const c = info.getCell(`A${i + 1}`); c.value = t; if (i === 0) c.font = { bold: true, size: 14, color: { argb: NAVY } }; });
  return workbook;
}

export const auditFileName = (from, to) => `stationery-activity_${from}_to_${to}.xlsx`;

export async function downloadAuditWorkbook(report) {
  const ExcelJS = (await import('exceljs')).default;
  const buffer = await buildAuditWorkbook(ExcelJS, report).xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url; link.download = auditFileName(report.range.from, report.range.to);
  document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
