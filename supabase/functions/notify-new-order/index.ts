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

const headers = { 'Content-Type': 'application/json' };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });

// Called by the Supabase Database Webhook (orders, INSERT only). Not callable without the shared secret.
Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'Method not allowed' });

  const expected = Deno.env.get('STATIONERY_WEBHOOK_SECRET') || '';
  const supplied = req.headers.get('x-stationery-webhook-secret') || '';
  if (expected.length < 24 || !timingSafeEqual(supplied, expected)) return reply(401, { error: 'Unauthorized webhook.' });

  const event = await req.json().catch(() => null);
  const reference = event?.record?.reference;
  if (!event || event.type !== 'INSERT' || event.table !== 'orders' || event.schema !== 'public' || typeof reference !== 'string') {
    return reply(200, { ignored: true });
  }

  let account;
  try { account = parseServiceAccount(Deno.env.get('FIREBASE_SERVICE_ACCOUNT_JSON')); }
  catch (error) { console.error((error as Error).message); return reply(500, { error: 'Firebase service account is not configured correctly.' }); }

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  // Trust the database, not the webhook body: the order must exist, and the summary comes from the saved row.
  const { data: order, error: orderError } = await supabase.from('orders')
    .select('reference, customer_name, order_type, pages, copies, total_amount').eq('reference', reference).maybeSingle();
  if (orderError) { console.error('Could not load order:', orderError.code); return reply(500, { error: 'Could not load the order.' }); }
  if (!order) return reply(200, { ignored: true, reason: 'Order not found.' });

  // Exactly-once: the first delivery claims the reference; webhook retries are ignored.
  const { error: claimError } = await supabase.from('stationery_push_sent').insert({ reference });
  if (claimError) {
    if (claimError.code === '23505') return reply(200, { duplicate: true });
    console.error('Could not record notification:', claimError.code, claimError.message);
    return reply(500, { error: 'Could not record the notification.' });
  }
  const release = () => supabase.from('stationery_push_sent').delete().eq('reference', reference);

  // Only devices of administrators who are still active in the allowlist.
  const { data: admins, error: adminsError } = await supabase.from('stationery_admins').select('user_id').eq('active', true);
  if (adminsError) { await release(); console.error('Could not load admins:', adminsError.code); return reply(500, { error: 'Could not load administrators.' }); }
  const adminIds = (admins || []).map((row: { user_id: string }) => row.user_id);
  const { data: devices, error: devicesError } = adminIds.length
    ? await supabase.from('stationery_push_devices').select('token').eq('active', true).in('user_id', adminIds)
    : { data: [], error: null };
  if (devicesError) { await release(); console.error('Could not load devices:', devicesError.code); return reply(500, { error: 'Could not load devices.' }); }
  if (!devices?.length) return reply(200, { sent: 0, message: 'No active administrator devices are registered.' });

  try {
    const accessToken = await getGoogleAccessToken(account);
    const data = {
      title: 'New Stationery order',
      body: `${order.reference} · ${String(order.customer_name || 'Customer').slice(0, 60)} · ${orderSummary(order)}`,
      reference: String(order.reference),
      url: '/admin?order=' + encodeURIComponent(String(order.reference))
    };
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
      await supabase.from('stationery_push_devices')
        .update({ active: false, last_error: 'FCM reported the token as invalid or expired', deactivated_at: new Date().toISOString() })
        .in('token', stale);
    }
    // If nothing at all was delivered, free the claim so a retry can try again.
    if (sent === 0 && failed > stale.length) await release();
    return reply(200, { sent, failed, deactivated: stale.length });
  } catch (error) {
    await release();
    console.error('Stationery FCM notification failed:', (error as Error).message);
    return reply(500, { error: 'Could not send push notifications.' });
  }
});
