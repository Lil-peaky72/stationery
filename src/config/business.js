// EDIT HERE: the values the shop owner is most likely to change.
// Product names, prices and photos are NOT here: they live in the database and are changed
// in the admin area (Inventory tab). See docs/CONFIGURATION.md for the full list of what to change where.

// ---- Branding shown on the website ------------------------------------------------------------
export const SHOP = {
  name: 'stationery',
  tagline: 'PRINT · BIND · SUPPLY',
  announcement: 'Your campus essentials, made simple',
  announcementNote: 'Friendly student prices',
  logoUrl: 'https://journals.udom.ac.tz/public/site/logo_udom.png',
  logoAlt: 'Official University of Dodoma logo'
};

// ---- Printing services -------------------------------------------------------------------------
// Fallback per-unit prices (TZS). The live prices are the rows of the `price_list` table, which the
// admin can change; these are used only until those have loaded. The database applies its own
// copy of the same rules when an order is saved (supabase/pricing-and-analytics.sql).
export const DEFAULT_PRICES = {
  print_bw: 100,      // printing, black & white, per page
  print_colour: 200,  // printing, colour, per page
  copy: 100,          // photocopying, per page
  form_page: 200,     // other university forms, per page
  binding: 500        // binding, per document
};

export const STATIONERY_ORDER_TYPE = 'Stationery purchase';
export const ORDER_TYPES = ['Printing', 'Photocopying', 'University form', 'Binding & finishing', STATIONERY_ORDER_TYPE];
export const PAGE_BASED_TYPES = ['Printing', 'Photocopying', 'University form'];

// Cards in the "Printing services" section (icons are chosen in the component).
export const SERVICE_CARDS = [
  { type: 'Printing', title: 'Document printing', text: 'Clear black & white or colour prints for notes, reports and coursework.' },
  { type: 'Photocopying', title: 'Photocopying', text: 'Sharp, reliable copies for class materials and important documents.' },
  { type: 'University form', title: 'University forms', text: 'Registration, clearance and other university forms printed neatly and ready to submit.' },
  { type: 'Binding & finishing', title: 'Binding & finishing', text: 'Neat spiral, comb and premium finishes for assignments and projects.' }
];

export const PAPER_SIZES = ['A4', 'A3', 'Letter', 'Legal'];
export const COLOUR_MODES = ['Black & white', 'Colour'];

// Limits on one order. The database enforces its own limits too.
export const MAX_COPIES = 100;
export const MAX_PAGES = 2000;

// ---- Customer documents ------------------------------------------------------------------------
export const DOCUMENT_TYPES = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;
export const MAX_DOCUMENT_MB = MAX_DOCUMENT_BYTES / (1024 * 1024);
// Private storage bucket for customer files. Keep in step with api/_retention.js.
export const DOCUMENT_BUCKET = 'print-jobs';
// Files are removed this long after printing (hours). The server job in api/_retention.js is what enforces it.
export const DOCUMENT_RETENTION_HOURS = 48;

// ---- Order workflow (admin) --------------------------------------------------------------------
export const ORDER_STATUSES = ['Pending', 'Printing', 'Printed', 'Failed', 'Ready for collection', 'Completed', 'Cancelled'];
// Statuses from which the print queue may (re)print an order.
export const PRINTABLE_STATUSES = ['Pending', 'Failed', 'Printed'];
// Two orders from the same customer with the same contents inside this window are flagged as a possible duplicate.
export const DUPLICATE_WINDOW_MINUTES = 10;
