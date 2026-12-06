// Finds orders that look like the same order submitted twice. This only warns: nothing is changed or hidden.
// Two orders are possible duplicates when they come from the same person, ask for exactly the same thing,
// and were placed within WINDOW_MINUTES of each other. Cancelled orders are ignored.
import { DUPLICATE_WINDOW_MINUTES as WINDOW_MINUTES } from '../../config/business.js';

const digits = (value) => String(value || '').replace(/\D/g, '');
const text = (value) => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

// Same person: same phone number, or same registration number when one is given.
const personKey = (order) => digits(order.phone) || text(order.registration_number) || text(order.customer_name);

function contentKey(order) {
  return JSON.stringify([
    text(order.order_type), text(order.file_name), Number(order.copies) || 0, text(order.paper_size), text(order.colour_mode),
    order.pages == null ? null : Number(order.pages), Boolean(order.add_binding), text(order.details), JSON.stringify(order.items ?? null),
    Number(order.total_amount) || 0
  ]);
}

// Returns a Map: order id -> { role: 'later' | 'earlier', other: reference of the other order }.
// 'later' is the newer copy (the one to cancel), 'earlier' is the one it duplicates.
export function findDuplicates(orders, windowMinutes = WINDOW_MINUTES) {
  const groups = new Map();
  for (const order of orders) {
    if (order.status === 'Cancelled' || !order.created_at) continue;
    const person = personKey(order);
    if (!person) continue;
    const key = person + '|' + contentKey(order);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(order);
  }
  const result = new Map();
  const limit = windowMinutes * 60000;
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    for (let i = 1; i < sorted.length; i += 1) {
      const gap = new Date(sorted[i].created_at) - new Date(sorted[i - 1].created_at);
      if (!(gap <= limit)) continue;
      result.set(sorted[i].id, { role: 'later', other: sorted[i - 1].reference });
      if (!result.has(sorted[i - 1].id)) result.set(sorted[i - 1].id, { role: 'earlier', other: sorted[i].reference });
    }
  }
  return result;
}

export const isCancellable = (order) => !['Cancelled', 'Completed', 'Printing'].includes(order.status);
