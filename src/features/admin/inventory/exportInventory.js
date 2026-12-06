import { dateKey, timeOfDay } from '../sales/analytics.js';
import { STATUS_LABELS, kindLabel } from './inventory.js';

const NAVY = 'FF102B56';
const TZS_FORMAT = '#,##0';
const excelDate = (key) => new Date(key + 'T00:00:00Z');

function addTable(workbook, name, columns, rows) {
  const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns.map(([header, width]) => ({ header, width }));
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  header.alignment = { vertical: 'middle', wrapText: true };
  header.height = 22;
  rows.forEach((item, index) => {
    const row = sheet.getRow(index + 2);
    row.values = columns.map(([, , get]) => get(item));
    columns.forEach(([, , , numFmt], i) => { if (numFmt) row.getCell(i + 1).numFmt = numFmt; });
  });
  if (rows.length > 0) sheet.autoFilter = { from: 'A1', to: { row: rows.length + 1, column: columns.length } };
  return sheet;
}

// Two sheets: where stock stands now, and every recorded movement in the chosen dates.
// Stock levels are "as of the moment of export". No cost or profit figures exist, so none are shown.
export function buildInventoryWorkbook(ExcelJS, { products, movements, range }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Stationery';
  workbook.created = new Date();

  addTable(workbook, 'Stock Levels', [
    ['Product', 30, (p) => p.name],
    ['SKU', 14, (p) => p.sku || ''],
    ['Category', 18, (p) => p.category || ''],
    ['Unit', 10, (p) => p.unit],
    ['Selling price (TZS)', 20, (p) => Number(p.price) || 0, TZS_FORMAT],
    ['In stock', 11, (p) => Number(p.quantity) || 0, TZS_FORMAT],
    ['Low stock level', 16, (p) => Number(p.low_stock_level) || 0, TZS_FORMAT],
    ['Status', 16, (p) => (p.active ? STATUS_LABELS[p.stock_status] || p.stock_status : 'Inactive')],
    ['Last movement', 14, (p) => (p.last_movement_at ? excelDate(dateKey(p.last_movement_at)) : ''), 'yyyy-mm-dd']
  ], products);

  addTable(workbook, 'Stock Movements', [
    ['Date', 13, (m) => excelDate(dateKey(m.created_at)), 'yyyy-mm-dd'],
    ['Time', 8, (m) => timeOfDay(m.created_at)],
    ['Product', 30, (m) => m.stationery_products?.name || ''],
    ['Reason', 24, (m) => kindLabel(m.kind)],
    ['Change', 10, (m) => Number(m.quantity_change), '+#,##0;-#,##0'],
    ['Note', 40, (m) => m.note || '']
  ], movements);

  const info = workbook.addWorksheet('About');
  info.columns = [{ width: 110 }];
  [
    'Stationery inventory report',
    `Movements from ${range.from} to ${range.to} (Dar es Salaam time). Stock levels are as of the time of export.`,
    'Quantities come from recorded stock movements. Orders do not change stock automatically.',
    'No purchase cost is recorded, so no stock value or profit is calculated.'
  ].forEach((text, i) => { const cell = info.getCell(`A${i + 1}`); cell.value = text; if (i === 0) cell.font = { bold: true, size: 14, color: { argb: NAVY } }; });
  return workbook;
}

export function inventoryFileName(from, to) {
  return `stationery-inventory_${from}_to_${to}.xlsx`;
}

// Loads Excel support only when the button is pressed.
export async function downloadInventoryWorkbook(report) {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = buildInventoryWorkbook(ExcelJS, report);
  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = inventoryFileName(report.range.from, report.range.to);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
