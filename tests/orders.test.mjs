// Business rules of the order form: pricing, the bag, the saved record and the messages shown to customers.
import { DEFAULT_PRICES, priceOrder, mergePrices, clampInt, describeServiceRate, formatTZS } from '../src/features/orders/pricing.js';
import { addToCart, changeQuantity, cartTotal } from '../src/features/shop/cart.js';
import { buildOrderDetails, buildOrderRecord, withoutPrintOptions, saveFailureMessage, placeOrder } from '../src/features/orders/submitOrder.js';
import { describePageCount } from '../src/features/documents/pageCountNote.js';
import { storagePathFor, isAllowedDocument, documentExtension } from '../src/features/documents/documents.js';
import { trackOrder } from '../src/features/orders/trackOrder.js';

let n = 0, f = 0;
const eq = (k, a, e) => { n++; if (JSON.stringify(a) !== JSON.stringify(e)) { f++; console.log('FAIL', k, JSON.stringify(a), JSON.stringify(e)); } };

// --- pricing: printing, photocopying, binding, forms (existing prices must not change) ---
eq('b&w print', priceOrder({ orderType: 'Printing', pages: 10, copies: 2, colourMode: 'Black & white' }).total, 2000);
eq('colour print', priceOrder({ orderType: 'Printing', pages: 10, copies: 1, colourMode: 'Colour' }).total, 2000);
eq('copy', priceOrder({ orderType: 'Photocopying', pages: 5, copies: 3 }).total, 1500);
eq('form', priceOrder({ orderType: 'University form', pages: 2, copies: 1 }).total, 400);
eq('binding only', priceOrder({ orderType: 'Binding & finishing', copies: 4 }).total, 2000);
eq('print + binding', priceOrder({ orderType: 'Printing', pages: 10, copies: 2, colourMode: 'Black & white', addBinding: true }).total, 3000);
eq('no pages = not ready', priceOrder({ orderType: 'Printing', pages: '', copies: 1 }).ready, false);
eq('stationery is not priced here', priceOrder({ orderType: 'Stationery purchase' }).ready, false);
eq('copies are clamped', priceOrder({ orderType: 'Photocopying', pages: 1, copies: 100000 }).total, 100 * 100);
eq('db prices override defaults', mergePrices([{ key: 'binding', price: '700' }, { key: 'nope', price: 5 }, { key: 'copy', price: -1 }]), { ...DEFAULT_PRICES, binding: 700 });
eq('clampInt', [clampInt('7', 1, 5, 1), clampInt('x', 1, 5, 3), clampInt(0, 1, 5, 1)], [5, 3, 1]);
eq('money format', formatTZS(18000), 'TZS 18,000');
eq('service rate text', describeServiceRate('Photocopying'), 'TZS 100 per page');

// --- the bag ---
const pen = { id: 'a', name: 'Pen', price: 200 }, book = { id: 'b', name: 'Book', price: 2500 };
let cart = addToCart(addToCart(addToCart([], pen), pen), book);
eq('add merges lines', cart.map((l) => [l.id, l.quantity]), [['a', 2], ['b', 1]]);
eq('bag total', cartTotal(cart), 2 * 200 + 2500);
eq('quantity to zero removes', changeQuantity(cart, 'b', -1).map((l) => l.id), ['a']);

// --- the saved record: stationery sends only ids and quantities ---
const quote = { ready: true, total: 1000 };
const fields = { customer_name: ' Asha ', phone: ' 0712 ', registration_number: '' };
const sRec = buildOrderRecord({ reference: 'STN-X', fields, orderType: 'Stationery purchase', details: '', cart, quote });
eq('stationery items are id+quantity only', sRec.items, [{ id: 'a', quantity: 2 }, { id: 'b', quantity: 1 }]);
eq('stationery has no print options', [sRec.copies, sRec.pages, sRec.paper_size], [undefined, undefined, undefined]);
eq('trimmed customer fields', [sRec.customer_name, sRec.phone, sRec.registration_number, sRec.details], ['Asha', '0712', null, null]);
const pRec = buildOrderRecord({ reference: 'STN-Y', fields, orderType: 'Printing', details: 'x', cart: [], quote, copies: 2, pages: '12', addBinding: true, paperSize: 'Bogus', colourMode: 'Colour' });
eq('print record', [pRec.items, pRec.total_amount, pRec.copies, pRec.pages, pRec.add_binding, pRec.paper_size, pRec.colour_mode], [[], 1000, 2, 12, true, 'A4', 'Colour']);
eq('fallback drops print options', Object.keys(withoutPrintOptions(pRec)).some((k) => ['copies', 'pages', 'paper_size', 'colour_mode', 'add_binding'].includes(k)), false);
eq('validation message shown', saveFailureMessage({ code: '22023', message: 'Product is not available' }), 'Product is not available');
eq('other errors get a generic message', saveFailureMessage({ code: '42501' }), 'Could not save your order. Please try again. (42501)');
eq('details for individual', buildOrderDetails({ typed: ' hi ', orderType: 'Photocopying', customerType: 'Individual', groupMembers: [] }), 'hi\n\nINDIVIDUAL ORDER');
eq('details for group print', buildOrderDetails({ typed: '', orderType: 'Printing', submissionMode: 'complete_document', customerType: 'Group', groupMembers: [{ full_name: 'A', registration_number: 'R1', phone: '1' }] }),
  'DOCUMENT MODE: Complete uploaded document (unchanged)\n\nGROUP ORDER (1 MEMBERS)\n1. A | R1 | 1');

// --- placeOrder with a fake database ---
function fakeDb({ insertError, uploadError } = {}) {
  const log = { uploads: [], inserts: [] };
  return { log, storage: { from: (b) => ({ upload: async (p) => { log.uploads.push([b, p]); return { error: uploadError || null }; } }) },
    from: () => ({ insert: async (row) => { log.inserts.push(row); const e = typeof insertError === 'function' ? insertError(row) : insertError; return { error: e || null }; } }) };
}
const baseState = { orderType: 'Photocopying', submissionMode: 'complete_document', customerType: 'Individual', groupMemberCount: 2, cart: [], quote: { ready: true, total: 500 }, copies: 1, billablePages: '5', addBinding: false, paperSize: 'A4', colourMode: 'Black & white' };
let db = fakeDb(); let saving = 0;
let r = await placeOrder(db, { fields, uploadedFile: null, state: baseState, onSaving: () => saving++ });
eq('copy order saved', [r.ok, /^STN-[0-9A-F]{10}$/.test(r.reference), db.log.inserts.length, saving], [true, true, 1, 1]);
r = await placeOrder(fakeDb(), { fields, uploadedFile: null, state: { ...baseState, orderType: 'Printing' } });
eq('printing needs a file', [r.ok, r.message], [false, 'Please attach the document you want printed.']);
r = await placeOrder(fakeDb(), { fields, uploadedFile: null, state: { ...baseState, quote: { ready: false, total: 0 } } });
eq('needs pages for a quote', r.ok, false);
db = fakeDb(); r = await placeOrder(db, { fields, uploadedFile: null, state: { ...baseState, orderType: 'Stationery purchase', cart } });
eq('stationery order sends ids only', db.log.inserts[0].items, [{ id: 'a', quantity: 2 }, { id: 'b', quantity: 1 }]);
db = fakeDb({ insertError: { code: '22023', message: 'Pen is not available' } }); r = await placeOrder(db, { fields, uploadedFile: null, state: { ...baseState, orderType: 'Stationery purchase', cart } });
eq('rejected by database: message passed on', [r.ok, r.message, r.duration], [false, 'Pen is not available', 7000]);
db = fakeDb({ insertError: (row) => (row.copies !== undefined ? { code: '42703' } : null) }); r = await placeOrder(db, { fields, uploadedFile: null, state: baseState });
eq('old database: saved without print options', [r.ok, db.log.inserts.length, db.log.inserts[1].copies], [true, 2, undefined]);
const file = new File([new Uint8Array(10)], 'My notes.pdf', { type: 'application/pdf' });
db = fakeDb(); r = await placeOrder(db, { fields, uploadedFile: file, state: { ...baseState, orderType: 'Printing' } });
eq('file uploaded to private bucket then saved', [r.ok, db.log.uploads[0][0], db.log.uploads[0][1].endsWith('/My_notes.pdf'), db.log.inserts[0].file_name, db.log.inserts[0].mime_type], [true, 'print-jobs', true, 'My notes.pdf', 'application/pdf']);
db = fakeDb({ uploadError: { message: 'x' } }); r = await placeOrder(db, { fields, uploadedFile: file, state: { ...baseState, orderType: 'Printing' } });
eq('upload failure: nothing saved', [r.ok, db.log.inserts.length], [false, 0]);
r = await placeOrder(fakeDb(), { fields, uploadedFile: new File([new Uint8Array(5)], 'x.exe'), state: { ...baseState, orderType: 'Photocopying' } });
eq('disallowed type is rejected', [r.ok, r.message], [false, 'Please attach a PDF or Word document (.pdf, .doc or .docx).']);
const big = new File([new Uint8Array(21 * 1024 * 1024)], 'big.pdf');
r = await placeOrder(fakeDb(), { fields, uploadedFile: big, state: { ...baseState, orderType: 'Photocopying' } });
eq('over 20 MB is rejected', r.message, 'The document must be 20 MB or smaller.');
r = await placeOrder(fakeDb(), { fields, uploadedFile: file, state: { ...baseState, orderType: 'Printing', submissionMode: 'cover_and_assignment', generatedCover: null } });
eq('cover mode needs a cover', r.ok, false);

// --- documents ---
eq('page note: pdf', describePageCount(3, 'pdf'), { pages: '3', note: '3 pages found in your PDF. You can change this if needed.' });
eq('page note: word', describePageCount(1, 'docx').note, 'Word says your document has 1 page. Please check this is right. You can change it.');
eq('page note: too many', describePageCount(5000, 'pdf').pages, '2000');
eq('page note: unknown .doc', describePageCount(null, 'doc').pages, '');
eq('storage path', storagePathFor('STN-1', 'a b/c.docx'), 'STN-1/a_b_c.docx');
eq('allowed types', [isAllowedDocument({ name: 'a.PDF' }), isAllowedDocument({ name: 'a.png' }), documentExtension('x.tar.gz')], [true, false, 'gz']);

// --- tracking ---
const seen = []; const rpc = (data, error) => ({ rpc: async (fn, args) => { seen.push([fn, args]); return { data, error }; } });
eq('tracking found', await trackOrder(rpc([{ status: 'Printed' }]), ' stn-abc '), { status: 'Printed' });
eq('tracking uses upper-case reference', seen[0], ['track_stationery_order', { order_reference: 'STN-ABC' }]);
eq('tracking not found', await trackOrder(rpc([]), 'x'), { error: 'No order was found with that reference.' });

console.log(`${n - f}/${n} order-flow checks passed`); process.exit(f ? 1 : 0);
