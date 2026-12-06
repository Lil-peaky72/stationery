// Pieces shared by every Excel export (sales, management, inventory, activity log).

export const NAVY = 'FF102B56';

export function styleHeader(row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  row.alignment = { vertical: 'middle', wrapText: true };
  row.height = 22;
}

// Builds the workbook with `build(ExcelJS)` and downloads it. Excel support is loaded only when a button is pressed.
export async function downloadWorkbook(build, fileName) {
  const ExcelJS = (await import('exceljs')).default;
  const buffer = await build(ExcelJS).xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
