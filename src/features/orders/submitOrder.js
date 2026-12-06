// Placing an order: checks the form, uploads the document, builds the record and saves it.
// All the business rules of the order form live here; App.jsx only collects the fields and shows the outcome.
//
// Prices: for a stationery purchase only product ids and quantities are sent. The database looks up the real
// prices and works out the total itself (supabase/product-catalogue.sql), so nothing sent from the browser can
// change what a customer pays.
import {
  COLOUR_MODES, DOCUMENT_BUCKET, MAX_COPIES, MAX_DOCUMENT_MB, MAX_PAGES, PAGE_BASED_TYPES, PAPER_SIZES, STATIONERY_ORDER_TYPE
} from '../../config/business.js';
import { clampInt } from './pricing.js';
import { cartToOrderItems } from '../shop/catalogue.js';
import { cartTotal } from '../shop/cart.js';
import { combineCoverAndAssignment } from '../documents/pdf-combine.js';
import { DOCUMENT_TYPES, MAX_DOCUMENT_BYTES, documentExtension, isAllowedDocument, storagePathFor } from '../documents/documents.js';

export const newOrderReference = () => 'STN-' + crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase();

// The free-text "details" saved with the order: what the customer wrote, how the document was prepared, and the group list.
export function buildOrderDetails({ typed, orderType, submissionMode, customerType, groupMembers }) {
  return [
    String(typed || '').trim(),
    orderType === 'Printing'
      ? (submissionMode === 'cover_and_assignment' ? 'DOCUMENT MODE: Generated UDOM cover + PDF assignment (combined PDF)' : 'DOCUMENT MODE: Complete uploaded document (unchanged)')
      : '',
    customerType === 'Group'
      ? `GROUP ORDER (${groupMembers.length} MEMBERS)\n${groupMembers.map((m, i) => `${i + 1}. ${m.full_name} | ${m.registration_number} | ${m.phone}`).join('\n')}`
      : 'INDIVIDUAL ORDER'
  ].filter(Boolean).join('\n\n');
}

// The row written to the `orders` table (before the file fields are added).
export function buildOrderRecord({ reference, fields, orderType, details, cart, quote, copies, pages, addBinding, paperSize, colourMode }) {
  const isStationery = orderType === STATIONERY_ORDER_TYPE;
  const order = {
    reference,
    customer_name: String(fields.customer_name || '').trim(),
    registration_number: String(fields.registration_number || '').trim() || null,
    phone: String(fields.phone || '').trim(),
    order_type: orderType,
    details: details || null,
    items: isStationery ? cartToOrderItems(cart) : [],
    total_amount: isStationery ? cartTotal(cart) : quote.total
  };
  if (!isStationery) {
    order.copies = clampInt(copies, 1, MAX_COPIES, 1);
    if (PAGE_BASED_TYPES.includes(orderType)) {
      order.pages = clampInt(pages, 1, MAX_PAGES, 1);
      order.add_binding = addBinding;
    }
    if (orderType === 'Printing' || orderType === 'University form') order.paper_size = PAPER_SIZES.includes(paperSize) ? paperSize : 'A4';
    if (orderType === 'Printing') order.colour_mode = COLOUR_MODES.includes(colourMode) ? colourMode : 'Black & white';
  }
  return order;
}

// Older databases may not have the print-option columns yet: the same order without them.
export function withoutPrintOptions(order) {
  const { copies: _c, paper_size: _p, colour_mode: _m, pages: _g, add_binding: _b, ...basic } = order;
  return basic;
}

export function saveFailureMessage(error) {
  return error.code === '22023' && error.message ? error.message : 'Could not save your order. Please try again. (' + (error.code || 'error') + ')';
}

// Returns { ok: true, reference, phone } or { ok: false, message, duration? }.
// `form` = { fields, uploadedFile }, `state` = the choices made on the page, `onSaving` is called once the
// checks pass and the real saving begins.
export async function placeOrder(supabase, { fields, uploadedFile, state, onSaving = () => {} }) {
  const { orderType, submissionMode, generatedCover, customerType, groupMemberCount, cart, quote, copies, billablePages, addBinding, paperSize, colourMode } = state;
  const fail = (message, duration) => ({ ok: false, message, duration });

  let documentFile = uploadedFile instanceof File && uploadedFile.size > 0 ? uploadedFile : null;
  const hasFile = orderType !== STATIONERY_ORDER_TYPE && Boolean(documentFile);

  if (orderType === 'Printing' && !hasFile) return fail('Please attach the document you want printed.');
  if (orderType === 'Printing' && submissionMode === 'cover_and_assignment') {
    if (!generatedCover) return fail('First create your cover page using the Document Workspace button above.');
    if (!documentFile || !/\.pdf$/i.test(documentFile.name)) return fail('Cover-page mode currently requires a PDF assignment.');
    try { documentFile = await combineCoverAndAssignment(generatedCover, documentFile); }
    catch (error) { console.error('PDF combination failed', error); return fail('Could not combine the cover and assignment. Please check that the PDF is not damaged or password-protected.'); }
  }
  if (orderType !== STATIONERY_ORDER_TYPE && !quote.ready) return fail('Please enter the number of pages so we can work out your cost.');
  if (hasFile) {
    if (!isAllowedDocument(documentFile)) return fail('Please attach a PDF or Word document (.pdf, .doc or .docx).');
    if (documentFile.size > MAX_DOCUMENT_BYTES) return fail(`The document must be ${MAX_DOCUMENT_MB} MB or smaller.`);
  }

  const groupMembers = customerType === 'Group' ? Array.from({ length: groupMemberCount }, (_, index) => ({
    full_name: String(fields[`member_name_${index}`] || '').trim(),
    registration_number: String(fields[`member_registration_${index}`] || '').trim(),
    phone: String(fields[`member_phone_${index}`] || '').trim()
  })) : [];
  const details = buildOrderDetails({ typed: fields.details, orderType, submissionMode, customerType, groupMembers });

  onSaving();
  const reference = newOrderReference();

  let filePath = null;
  if (hasFile) {
    filePath = storagePathFor(reference, documentFile.name);
    const { error: uploadError } = await supabase.storage
      .from(DOCUMENT_BUCKET)
      .upload(filePath, documentFile, { contentType: DOCUMENT_TYPES[documentExtension(documentFile.name)], upsert: false });
    if (uploadError) {
      console.error('Document upload failed', uploadError);
      return fail('Could not upload your document. Please try again, or send it as a PDF.');
    }
  }

  const order = buildOrderRecord({ reference, fields, orderType, details, cart, quote, copies, pages: billablePages, addBinding, paperSize, colourMode });
  if (hasFile) {
    order.file_path = filePath;
    order.file_name = documentFile.name.slice(0, 200);
    order.mime_type = DOCUMENT_TYPES[documentExtension(documentFile.name)];
  }

  let { error } = await supabase.from('orders').insert(order);
  if (error && ['42501', 'PGRST204', '42703'].includes(error.code) && order.copies !== undefined) {
    // The database has not been updated for print options or page counts yet
    // (supabase/printing-hardening.sql and supabase/pricing-and-analytics.sql). Save the order without them rather than losing it.
    ({ error } = await supabase.from('orders').insert(withoutPrintOptions(order)));
  }
  if (error) {
    console.error('Order could not be saved', error);
    return fail(saveFailureMessage(error), 7000);
  }
  return { ok: true, reference, phone: order.phone || '' };
}
