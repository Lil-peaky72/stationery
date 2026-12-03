import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0';

// ===== BEGIN INLINED FROM _shared/fcm.ts (keep identical; checked by a test) =====
// Firebase Cloud Messaging HTTP v1 helpers. No Deno-only APIs, so they can be unit tested.

interface ServiceAccount { client_email: string; private_key: string; project_id: string }

function base64url(input: string | Uint8Array): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

// Parses the service-account secret. Never logs or returns the private key.
function parseServiceAccount(text: string | undefined): ServiceAccount {
  if (!text) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not set.');
  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(text); } catch { throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.'); }
  const { client_email, private_key, project_id } = parsed as Record<string, string>;
  if (!client_email || !private_key || !project_id) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is missing client_email, private_key or project_id.');
  // Secrets pasted through some dashboards keep literal "\n" sequences.
  return { client_email, project_id, private_key: private_key.replace(/\\n/g, '\n') };
}

// OAuth2 access token for FCM HTTP v1, signed with the service-account key (RS256 JWT bearer grant).
async function getGoogleAccessToken(account: ServiceAccount, fetchImpl: typeof fetch = fetch, nowMs = Date.now()): Promise<string> {
  const now = Math.floor(nowMs / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64url(JSON.stringify({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }));
  const unsigned = header + '.' + claim;
  const key = await crypto.subtle.importKey(
    'pkcs8', pemToArrayBuffer(account.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']
  );
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const response = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: unsigned + '.' + base64url(new Uint8Array(signature))
    })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.access_token) {
    throw new Error('Google OAuth token request failed: ' + (result.error_description || result.error || response.status));
  }
  return result.access_token as string;
}

type SendResult = { ok: true } | { ok: false; invalidToken: boolean; status: number; reason: string };

// Sends one data-only web push message to one FCM registration token.
async function sendToToken(
  projectId: string, accessToken: string, token: string, data: Record<string, string>, fetchImpl: typeof fetch = fetch
): Promise<SendResult> {
  const response = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { token, data, webpush: { headers: { Urgency: 'high', TTL: '86400' } } } })
  });
  if (response.ok) return { ok: true };
  const body = await response.json().catch(() => ({}));
  const details: Array<{ errorCode?: string }> = body?.error?.details || [];
  const code = details.find((d) => d.errorCode)?.errorCode || body?.error?.status || '';
  // UNREGISTERED (404) means the token expired or the app was uninstalled; INVALID_ARGUMENT means it is malformed.
  const invalidToken = code === 'UNREGISTERED' || response.status === 404 ||
    (code === 'INVALID_ARGUMENT' && /registration token|token/i.test(String(body?.error?.message || '')));
  return { ok: false, invalidToken, status: response.status, reason: String(code || body?.error?.message || 'unknown').slice(0, 120) };
}

function timingSafeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

// A real FCM registration token is a long URL-safe string like "dX3...:APA91b...". Installation IDs are 22 characters.
function isPlausibleFcmToken(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 100 && value.length <= 4096 && /^[A-Za-z0-9_:\-.]+$/.test(value);
}

function orderSummary(order: Record<string, unknown>): string {
  const parts = [String(order.order_type || 'Order')];
  const pages = Number(order.pages), copies = Number(order.copies);
  if (pages > 0) parts.push(`${pages} page${pages === 1 ? '' : 's'}${copies > 1 ? ' × ' + copies : ''}`);
  const total = Number(order.total_amount);
  if (total > 0) parts.push('TZS ' + Math.round(total).toLocaleString('en-US'));
  return parts.join(' · ');
}
// ===== END INLINED =====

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

const headers = { 'Content-Type': 'application/json' };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });

// Called by the Supabase Database Webhook (orders, UPDATE only). Tells the customer's registered browsers about a
// status change. Not callable without the shared secret.
Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'Method not allowed' });

  const expected = Deno.env.get('STATIONERY_WEBHOOK_SECRET') || '';
  const supplied = req.headers.get('x-stationery-webhook-secret') || '';
  if (expected.length < 24 || !timingSafeEqual(supplied, expected)) return reply(401, { error: 'Unauthorized webhook.' });

  const event = await req.json().catch(() => null);
  const reference = event?.record?.reference;
  const newStatus = event?.record?.status;
  const oldStatus = event?.old_record?.status;
  if (!event || event.type !== 'UPDATE' || event.table !== 'orders' || event.schema !== 'public' || typeof reference !== 'string') {
    return reply(200, { ignored: true });
  }
  if (oldStatus === newStatus) return reply(200, { ignored: true, reason: 'Status did not change.' });
  const message = customerMessage(newStatus, reference);
  if (!message) return reply(200, { ignored: true, reason: 'This status is not announced.' });

  let account;
  try { account = parseServiceAccount(Deno.env.get('FIREBASE_SERVICE_ACCOUNT_JSON')); }
  catch (error) { console.error((error as Error).message); return reply(500, { error: 'Firebase service account is not configured correctly.' }); }

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  // Trust the database, not the webhook body: the order must exist and still have this status.
  const { data: order, error: orderError } = await supabase.from('orders').select('reference, status').eq('reference', reference).maybeSingle();
  if (orderError) { console.error('Could not load order:', orderError.code); return reply(500, { error: 'Could not load the order.' }); }
  if (!order) return reply(200, { ignored: true, reason: 'Order not found.' });
  if (order.status !== newStatus) return reply(200, { ignored: true, reason: 'The status has changed again since.' });

  // Exactly-once per status change: the first delivery claims the key; webhook retries are ignored.
  const eventKey = statusEventKey(reference, oldStatus, newStatus, Date.now());
  const { error: claimError } = await supabase.from('stationery_push_status_sent').insert({ event_key: eventKey });
  if (claimError) {
    if (claimError.code === '23505') return reply(200, { duplicate: true });
    console.error('Could not record notification:', claimError.code, claimError.message);
    return reply(500, { error: 'Could not record the notification.' });
  }
  const release = () => supabase.from('stationery_push_status_sent').delete().eq('event_key', eventKey);

  // Only browsers registered for THIS order.
  const { data: devices, error: devicesError } = await supabase.from('stationery_customer_push')
    .select('token').eq('reference', order.reference).eq('active', true);
  if (devicesError) { await release(); console.error('Could not load devices:', devicesError.code); return reply(500, { error: 'Could not load devices.' }); }
  if (!devices?.length) return reply(200, { sent: 0, message: 'No customer device is registered for this order.' });

  try {
    const accessToken = await getGoogleAccessToken(account);
    const data = { title: 'Stationery order update', body: message, reference: String(order.reference), kind: 'order-status', status: String(newStatus), url: '/' };
    let sent = 0, failed = 0;
    const stale: string[] = [];
    await Promise.all(devices.map(async ({ token }: { token: string }) => {
      const result = await sendToToken(account.project_id, accessToken, token, data);
      if (result.ok) { sent++; return; }
      failed++;
      if (result.invalidToken) stale.push(token);
      console.error('FCM send failed:', result.status, result.reason);
    }));
    if (stale.length) {
      await supabase.from('stationery_customer_push')
        .update({ active: false, last_error: 'FCM reported the token as invalid or expired', deactivated_at: new Date().toISOString() })
        .eq('reference', order.reference).in('token', stale);
    }
    if (sent === 0 && failed > stale.length) await release();
    return reply(200, { sent, failed, deactivated: stale.length });
  } catch (error) {
    await release();
    console.error('Stationery customer notification failed:', (error as Error).message);
    return reply(500, { error: 'Could not send notifications.' });
  }
});
