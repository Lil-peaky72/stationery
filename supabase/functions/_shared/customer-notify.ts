// Pure helpers for customer order-update notifications. No Deno or network APIs, so they can be unit tested.
// This block is copied (identically) into register-customer-device and notify-order-status, because Edge Functions
// deployed from the CLI must be self-contained. A test checks that the copies match.

const STATUS_MESSAGES: Record<string, (reference: string) => string> = {
  'Printing': (r) => `Your stationery order ${r} is being printed.`,
  'Printed': (r) => `Your stationery order ${r} has been printed.`,
  'Failed': (r) => `We had a problem printing your order ${r}. The shop is looking into it.`,
  'Ready for collection': (r) => `Your stationery order ${r} is ready for collection.`,
  'Completed': (r) => `Your stationery order ${r} is complete. Thank you!`,
  'Cancelled': (r) => `Your stationery order ${r} was cancelled. Please contact the shop if this is a surprise.`
};

// Statuses a customer is told about. Pending is the order they just placed, so it is not announced.
function customerMessage(status: unknown, reference: string): string | null {
  const make = typeof status === 'string' ? STATUS_MESSAGES[status] : undefined;
  return make ? make(reference) : null;
}

function isValidReference(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]{2,39}$/.test(value.trim());
}

const phoneDigits = (value: unknown): string => String(value ?? '').replace(/\D/g, '');

// Same phone number written differently (0712 345 678, +255 712 345 678) still matches: compare the last 9 digits.
function phonesMatch(a: unknown, b: unknown): boolean {
  const x = phoneDigits(a), y = phoneDigits(b);
  if (x.length < 7 || y.length < 7) return false;
  const n = Math.min(9, x.length, y.length);
  return x.slice(-n) === y.slice(-n);
}

// One status change = one key. The minute bucket collapses webhook retries but still lets a real repeat
// (for example Printed, Failed, Printed) through.
function statusEventKey(reference: string, oldStatus: unknown, newStatus: unknown, atMs: number): string {
  return [reference.toUpperCase(), String(oldStatus ?? ''), String(newStatus ?? ''), Math.floor(atMs / 60000)].join('|');
}
