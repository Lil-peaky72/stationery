import ExcelJS from '../node_modules/exceljs/excel.js';
import * as inv from '../src/features/admin/inventory/inventory.js';
import { buildInventoryWorkbook, inventoryFileName } from '../src/features/admin/inventory/exportInventory.js';

let fail = 0, n = 0;
const eq = (name, a, e) => { n++; if (JSON.stringify(a) !== JSON.stringify(e)) { fail++; console.log('FAIL', name, '\n  got     ', JSON.stringify(a), '\n  expected', JSON.stringify(e)); } };

// whole numbers
eq('parse 40', inv.parseWholeNumber('40'), 40);
eq('parse with comma', inv.parseWholeNumber(' 1,250 '), 1250);
eq('parse decimal rejected', Number.isNaN(inv.parseWholeNumber('2.5')), true);
eq('parse negative rejected', Number.isNaN(inv.parseWholeNumber('-3')), true);
eq('parse letters rejected', Number.isNaN(inv.parseWholeNumber('12a')), true);
eq('parse blank rejected', Number.isNaN(inv.parseWholeNumber('')), true);
eq('parse exponent rejected', Number.isNaN(inv.parseWholeNumber('1e3')), true);

// product form
let r = inv.validateProduct({ name: '  Blue Pen ', sku: ' PEN-B ', category: '', unit: '', price: '500', lowStock: '5', openingQty: '20', active: true }, { creating: true });
eq('valid product', [r.errors, r.value], [{}, { name: 'Blue Pen', sku: 'PEN-B', category: null, unit: 'piece', price: 500, low_stock_level: 5, active: true, openingQty: 20 }]);
r = inv.validateProduct({ name: '', price: 'abc', lowStock: '-1', openingQty: '0', unit: 'x'.repeat(21) }, { creating: true });
eq('invalid product', Object.keys(r.errors).sort(), ['lowStock', 'name', 'openingQty', 'price', 'unit']);
eq('no value when invalid', r.value, null);
r = inv.validateProduct({ name: 'A', price: '', lowStock: '', openingQty: '7', active: false }, { creating: false });
eq('blank price and level become 0, opening ignored when editing', [r.value.price, r.value.low_stock_level, r.value.openingQty, r.value.active], [0, 0, 0, false]);
eq('price above the limit', 'price' in inv.validateProduct({ name: 'A', price: '100000001' }, { creating: true }).errors, true);
eq('name too long', 'name' in inv.validateProduct({ name: 'x'.repeat(121) }, { creating: true }).errors, true);

// stock changes
eq('add ok', inv.validateStockChange({ direction: 'add', kind: 'restock', quantityText: '12', current: 0 }), { change: 12 });
eq('remove ok', inv.validateStockChange({ direction: 'remove', kind: 'sale', quantityText: '3', current: 10 }), { change: -3 });
eq('remove everything ok', inv.validateStockChange({ direction: 'remove', kind: 'lost', quantityText: '10', current: 10 }), { change: -10 });
eq('remove too much', inv.validateStockChange({ direction: 'remove', kind: 'sale', quantityText: '11', current: 10 }).error, 'Only 10 in stock, so 11 cannot be removed.');
eq('zero rejected', 'error' in inv.validateStockChange({ direction: 'add', kind: 'restock', quantityText: '0', current: 0 }), true);
eq('decimal rejected', 'error' in inv.validateStockChange({ direction: 'add', kind: 'restock', quantityText: '1.5', current: 0 }), true);
eq('reason must match direction', 'error' in inv.validateStockChange({ direction: 'add', kind: 'sale', quantityText: '1', current: 0 }), true);
eq('correction works both ways', [inv.validateStockChange({ direction: 'add', kind: 'correction', quantityText: '2', current: 0 }).change, inv.validateStockChange({ direction: 'remove', kind: 'correction', quantityText: '2', current: 5 }).change], [2, -2]);
eq('long note rejected', 'error' in inv.validateStockChange({ direction: 'add', kind: 'restock', quantityText: '1', current: 0, note: 'x'.repeat(301) }), true);

// errors in plain words
eq('missing table', inv.describeError({ code: 'PGRST205', message: "Could not find the table 'public.stationery_product_stock' in the schema cache" }).missing, true);
eq('duplicate', inv.describeError({ code: '23505', message: 'duplicate key' }).message, 'A product with that name or SKU already exists.');
eq('permission', inv.describeError({ code: '42501', message: 'permission denied' }).message, 'You do not have permission to do that.');
eq('not enough stock passes through', inv.describeError({ code: '23514', message: 'Not enough stock: 3 in stock, cannot remove 5' }).message, 'Not enough stock: 3 in stock, cannot remove 5');
eq('other keeps the message', inv.describeError({ message: 'boom' }), { missing: false, message: 'boom' });

// list, filters, summary
const rows = [
  { id: 1, name: 'Pen', sku: 'P1', category: 'Writing', active: true, quantity: 20, stock_status: 'ok' },
  { id: 2, name: 'Stapler', sku: 'S1', category: 'Office', active: true, quantity: 3, stock_status: 'low' },
  { id: 3, name: 'Glue', sku: null, category: 'Office', active: true, quantity: 0, stock_status: 'out' },
  { id: 4, name: 'Old Tape', sku: 'T0', category: 'Office', active: false, quantity: 0, stock_status: 'out' },
  { id: 5, name: 'Ruler', sku: 'R1', category: 'Office', active: true, quantity: 8, stock_status: 'ok' }
];
eq('summary ignores inactive products', inv.summarizeStock(rows), { products: 4, inactive: 1, low: 1, out: 1, units: 31 });
eq('all hides inactive', inv.filterProducts(rows, { status: 'all' }).map((r) => r.id), [1, 2, 3, 5]);
eq('inactive filter', inv.filterProducts(rows, { status: 'inactive' }).map((r) => r.id), [4]);
eq('low filter', inv.filterProducts(rows, { status: 'low' }).map((r) => r.id), [2]);
eq('out filter excludes inactive', inv.filterProducts(rows, { status: 'out' }).map((r) => r.id), [3]);
eq('search by category', inv.filterProducts(rows, { search: ' office ' }).map((r) => r.id), [2, 3, 5]);
eq('search by sku', inv.filterProducts(rows, { search: 'p1' }).map((r) => r.id), [1]);
eq('attention list: out first, inactive never', inv.needsAttention(rows).map((r) => r.id), [3, 2]);

// data calls with a fake client
const calls = [];
const builder = (table, result) => {
  const b = { table, ops: [], select(...a) { b.ops.push(['select', ...a]); return b; }, insert(v) { b.ops.push(['insert', v]); return b; }, update(v) { b.ops.push(['update', v]); return b; }, eq(...a) { b.ops.push(['eq', ...a]); return b; }, gte(...a) { b.ops.push(['gte', ...a]); return b; }, lt(...a) { b.ops.push(['lt', ...a]); return b; }, order(...a) { b.ops.push(['order', ...a]); return b; }, single() { b.ops.push(['single']); return b; }, range(...a) { b.ops.push(['range', ...a]); return b; }, then(res, rej) { return Promise.resolve(result(b)).then(res, rej); } };
  calls.push(b); return b;
};
let c = { from: (t) => builder(t, () => ({ data: { id: 'new-id', name: 'Pen' }, error: null })), rpc: async (fn, args) => { calls.push({ rpc: fn, args }); return { data: { quantity_after: 20 }, error: null }; } };
let out = await inv.createProduct(c, { name: 'Pen', sku: null, category: null, unit: 'piece', price: 500, low_stock_level: 5, active: true, openingQty: 20 });
const insertOp = calls.find((x) => x.table === 'stationery_products').ops.find((o) => o[0] === 'insert')[1];
eq('quantity is never written to the product row', 'openingQty' in insertOp || 'quantity' in insertOp, false);
eq('opening stock goes through the movement function', calls.find((x) => x.rpc), { rpc: 'stationery_record_stock', args: { p_product_id: 'new-id', p_kind: 'opening', p_change: 20, p_note: 'Opening stock' } });
eq('create result', [out.product.id, out.openingFailed], ['new-id', '']);
c = { from: (t) => builder(t, () => ({ data: { id: 'x' }, error: null })), rpc: async () => ({ data: null, error: { code: '42501', message: 'Not authorized' } }) };
out = await inv.createProduct(c, { name: 'Pen', sku: null, category: null, unit: 'piece', price: 0, low_stock_level: 5, active: true, openingQty: 5 });
eq('product kept when opening stock fails', [out.product.id, out.openingFailed], ['x', 'You do not have permission to do that.']);
c = { from: (t) => builder(t, () => ({ data: null, error: { code: '23505', message: 'dup' } })) };
let threw = null; try { await inv.createProduct(c, { name: 'Pen', openingQty: 0 }); } catch (e) { threw = e.code; }
eq('create error is thrown', threw, '23505');
calls.length = 0;
c = { from: (t) => builder(t, () => ({ data: null, error: null })) };
await inv.updateProduct(c, 'p1', { name: 'Pen', price: 600, openingQty: 0 });
eq('update sends no opening quantity', calls[0].ops.find((o) => o[0] === 'update')[1], { name: 'Pen', price: 600 });

// paging for exports: 2,500 rows come back in blocks of 1,000, in order, with no gaps
const all = Array.from({ length: 2500 }, (_, i) => ({ id: i + 1 }));
const ranges = [];
c = { from: (t) => builder(t, (b) => { const r = b.ops.find((o) => o[0] === 'range'); ranges.push([r[1], r[2]]); return { data: all.slice(r[1], r[2] + 1), error: null }; }) };
const got = await inv.loadAllMovements(c, { start: 'a', end: 'b' });
eq('export paging', [got.length, got[0].id, got[2499].id, ranges], [2500, 1, 2500, [[0, 999], [1000, 1999], [2000, 2999]]]);
ranges.length = 0;
const exact = Array.from({ length: 1000 }, (_, i) => ({ id: i }));
c = { from: (t) => builder(t, (b) => { const r = b.ops.find((o) => o[0] === 'range'); ranges.push(r[1]); return { data: r[1] === 0 ? exact : [], error: null }; }) };
eq('exactly 1000 rows needs one more empty page', [(await inv.loadAllMovements(c, { start: 'a', end: 'b' })).length, ranges], [1000, [0, 1000]]);
c = { from: (t) => builder(t, () => ({ data: null, error: { message: 'bad' } })) };
threw = null; try { await inv.loadAllMovements(c, { start: 'a', end: 'b' }); } catch (e) { threw = e.message; }
eq('paging error is thrown', threw, 'bad');
c = { from: (t) => builder(t, () => ({ data: [{ id: 1 }], error: null, count: 57 })) };
eq('movement list reports the total', (await inv.loadMovements(c, { start: 'a', end: 'b', productId: 'p' })).total, 57);

// workbook
const products = [
  { name: 'Blue Pen', sku: 'P1', category: 'Writing', unit: 'piece', price: 500, quantity: 12, low_stock_level: 5, active: true, stock_status: 'ok', last_movement_at: '2026-11-30T21:30:00Z' },
  { name: 'Glue', sku: null, category: null, unit: 'piece', price: 800, quantity: 0, low_stock_level: 3, active: true, stock_status: 'out', last_movement_at: null },
  { name: 'Old', sku: null, category: null, unit: 'piece', price: 100, quantity: 0, low_stock_level: 0, active: false, stock_status: 'out', last_movement_at: null }
];
const movements = [{ created_at: '2026-11-05T10:00:00Z', quantity_change: 10, kind: 'opening', note: 'Start', stationery_products: { name: 'Blue Pen' } }, { created_at: '2026-11-06T10:00:00Z', quantity_change: -3, kind: 'sale', note: null, stationery_products: { name: 'Blue Pen' } }];
const wb = buildInventoryWorkbook(ExcelJS, { products, movements, range: { from: '2026-11-01', to: '2026-11-30' } });
const back = new ExcelJS.Workbook(); await back.xlsx.load(await wb.xlsx.writeBuffer());
eq('sheets', back.worksheets.map((s) => s.name), ['Stock Levels', 'Stock Movements', 'About']);
const sl = back.getWorksheet('Stock Levels');
eq('stock rows', sl.rowCount, 4);
eq('status labels', [sl.getCell('H2').value, sl.getCell('H3').value, sl.getCell('H4').value], ['In stock', 'Out of stock', 'Inactive']);
eq('stock numbers', [sl.getCell('E2').value, sl.getCell('F2').value], [500, 12]);
eq('last movement date uses Dar es Salaam time', sl.getCell('I2').value.toISOString().slice(0, 10), '2026-12-01');
const sm = back.getWorksheet('Stock Movements');
eq('movement rows', [sm.rowCount, sm.getCell('D2').value, sm.getCell('E2').value, sm.getCell('E3').value, sm.getCell('D3').value], [3, 'Opening stock', 10, -3, 'Sold']);
const empty = buildInventoryWorkbook(ExcelJS, { products: [], movements: [], range: { from: '2026-11-01', to: '2026-11-30' } });
const eb = new ExcelJS.Workbook(); await eb.xlsx.load(await empty.xlsx.writeBuffer());
eq('empty workbook still opens', eb.worksheets.length, 3);
eq('file name', inventoryFileName('2026-11-01', '2026-11-30'), 'stationery-inventory_2026-11-01_to_2026-11-30.xlsx');
console.log(`${n - fail}/${n} inventory logic checks passed`);
process.exit(fail ? 1 : 0);
