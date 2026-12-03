import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0';

// ===== BEGIN INLINED FROM _shared/customer-notify.ts (keep identical; checked by a test) =====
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
// ===== END INLINED =====

// A real FCM registration token is a long URL-safe string. Installation IDs are far shorter.
function isPlausibleFcmToken(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 100 && value.length <= 4096 && /^[A-Za-z0-9_:\-.]+$/.test(value);
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json'
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: corsHeaders });
const MAX_DEVICES_PER_ORDER = 5;

// Lets a customer's browser ask for (or stop) updates about ONE order. Customers have no accounts, so the order is
// proven with its reference AND the phone number used on it. Nothing about the order is returned.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return reply(405, { error: 'Method not allowed' });

  const body = await req.json().catch(() => ({}));
  const action = body.action === 'disable' ? 'disable' : 'enable';
  const reference = typeof body.reference === 'string' ? body.reference.trim() : '';
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (!isValidReference(reference)) return reply(400, { error: 'Enter a valid order reference.' });
  if (!isPlausibleFcmToken(token)) return reply(400, { error: 'Invalid push registration token.' });

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: order, error: orderError } = await supabase.from('orders')
    .select('reference, phone, status').ilike('reference', reference).maybeSingle();
  if (orderError) { console.error('Could not load order:', orderError.code); return reply(500, { error: 'Could not check the order. Please try again.' }); }
  // The same answer whether the order is missing or the phone is wrong, so references cannot be probed.
  if (!order || !phonesMatch(order.phone, body.phone)) return reply(404, { error: 'We could not match that order and phone number.' });

  const now = new Date().toISOString();
  if (action === 'disable') {
    const { error } = await supabase.from('stationery_customer_push')
      .update({ active: false, deactivated_at: now, updated_at: now }).eq('reference', order.reference).eq('token', token);
    if (error) { console.error('Could not turn updates off:', error.code, error.message); return reply(500, { error: 'Could not turn updates off.' }); }
    return reply(200, { success: true, enabled: false });
  }

  if (order.status === 'Completed' || order.status === 'Cancelled') {
    return reply(409, { error: 'This order is already finished, so there are no more updates to send.' });
  }
  const { data: existing, error: countError } = await supabase.from('stationery_customer_push')
    .select('token').eq('reference', order.reference).eq('active', true);
  if (countError) { console.error('Could not count devices:', countError.code); return reply(500, { error: 'Could not save this device.' }); }
  const others = (existing || []).filter((row: { token: string }) => row.token !== token);
  if (others.length >= MAX_DEVICES_PER_ORDER) return reply(400, { error: 'This order already has the maximum number of devices.' });

  const { error: saveError } = await supabase.from('stationery_customer_push').upsert({
    reference: order.reference,
    token,
    user_agent: typeof body.userAgent === 'string' ? body.userAgent.slice(0, 500) : null,
    active: true,
    last_error: null,
    deactivated_at: null,
    updated_at: now
  }, { onConflict: 'reference,token' });
  if (saveError) { console.error('Could not save customer device:', saveError.code, saveError.message); return reply(500, { error: 'Could not save this device for updates.' }); }
  return reply(200, { success: true, enabled: true });
});
