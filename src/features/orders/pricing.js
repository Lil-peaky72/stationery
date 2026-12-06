// Price rules shared by the order form and the admin pages. The numbers themselves are in config/business.js.
// The database applies the same rules when an order is saved (supabase/pricing-and-analytics.sql),
// so a customer cannot change what they are charged.

import { DEFAULT_PRICES, MAX_COPIES, MAX_PAGES, ORDER_TYPES, PAGE_BASED_TYPES } from '../../config/business.js';
export { DEFAULT_PRICES, MAX_COPIES, MAX_PAGES, ORDER_TYPES, PAGE_BASED_TYPES };

export function formatTZS(amount) {
  return 'TZS ' + Math.round(Number(amount) || 0).toLocaleString('en-US');
}

export function clampInt(value, min, max, fallback) {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

// Merge prices loaded from the database over the defaults, ignoring anything that is not a valid price.
export function mergePrices(rows) {
  const prices = { ...DEFAULT_PRICES };
  for (const row of rows || []) {
    if (row && row.key in prices && Number.isFinite(Number(row.price)) && Number(row.price) >= 0) {
      prices[row.key] = Number(row.price);
    }
  }
  return prices;
}

function ratePerPage(orderType, colourMode, prices = DEFAULT_PRICES) {
  if (orderType === 'Printing') return colourMode === 'Colour' ? prices.print_colour : prices.print_bw;
  if (orderType === 'Photocopying') return prices.copy;
  if (orderType === 'University form') return prices.form_page;
  return 0;
}

// Works out the cost of a service order and explains it line by line.
// For "Binding & finishing", `copies` is the number of documents to bind.
export function priceOrder({ orderType, pages, copies, colourMode, addBinding }, prices = DEFAULT_PRICES) {
  const rates = { ...DEFAULT_PRICES, ...prices };
  const pageCount = clampInt(pages, 0, MAX_PAGES, 0);
  const copyCount = clampInt(copies, 1, MAX_COPIES, 1);
  const lines = [];

  if (orderType === 'Binding & finishing') {
    lines.push({
      label: `Binding: ${copyCount} ${copyCount === 1 ? 'document' : 'documents'} × ${formatTZS(rates.binding)}`,
      amount: copyCount * rates.binding
    });
  } else if (PAGE_BASED_TYPES.includes(orderType)) {
    if (pageCount < 1) return { ready: false, lines: [], total: 0 };
    const rate = ratePerPage(orderType, colourMode, rates);
    const what = orderType === 'Printing'
      ? (colourMode === 'Colour' ? 'Colour printing' : 'Black & white printing')
      : orderType === 'Photocopying' ? 'Photocopying' : 'University form';
    lines.push({
      label: `${what}: ${pageCount} ${pageCount === 1 ? 'page' : 'pages'} × ${copyCount} ${copyCount === 1 ? 'copy' : 'copies'} × ${formatTZS(rate)}`,
      amount: pageCount * copyCount * rate
    });
    if (addBinding) {
      lines.push({
        label: `Binding: ${copyCount} ${copyCount === 1 ? 'document' : 'documents'} × ${formatTZS(rates.binding)}`,
        amount: copyCount * rates.binding
      });
    }
  } else {
    return { ready: false, lines: [], total: 0 };
  }

  return { ready: true, lines, total: lines.reduce((sum, line) => sum + line.amount, 0) };
}

// The "from" prices printed on the service cards.
export function describeServiceRate(type, prices = DEFAULT_PRICES) {
  if (type === 'Printing') return `${formatTZS(prices.print_bw)} black & white · ${formatTZS(prices.print_colour)} colour, per page`;
  if (type === 'Photocopying') return `${formatTZS(prices.copy)} per page`;
  if (type === 'University form') return `${formatTZS(prices.form_page)} per page`;
  if (type === 'Binding & finishing') return `${formatTZS(prices.binding)} per document`;
  return '';
}
