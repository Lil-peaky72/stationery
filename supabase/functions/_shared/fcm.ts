// Firebase Cloud Messaging HTTP v1 helpers. No Deno-only APIs, so they can be unit tested.

export interface ServiceAccount { client_email: string; private_key: string; project_id: string }

export function base64url(input: string | Uint8Array): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

export function pemToArrayBuffer(pem: string): ArrayBuffer {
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
export function parseServiceAccount(text: string | undefined): ServiceAccount {
  if (!text) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not set.');
  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(text); } catch { throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.'); }
  const { client_email, private_key, project_id } = parsed as Record<string, string>;
  if (!client_email || !private_key || !project_id) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is missing client_email, private_key or project_id.');
  // Secrets pasted through some dashboards keep literal "\n" sequences.
  return { client_email, project_id, private_key: private_key.replace(/\\n/g, '\n') };
}

// OAuth2 access token for FCM HTTP v1, signed with the service-account key (RS256 JWT bearer grant).
export async function getGoogleAccessToken(account: ServiceAccount, fetchImpl: typeof fetch = fetch, nowMs = Date.now()): Promise<string> {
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

export type SendResult = { ok: true } | { ok: false; invalidToken: boolean; status: number; reason: string };

// Sends one data-only web push message to one FCM registration token.
export async function sendToToken(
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

export function timingSafeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

// A real FCM registration token is a long URL-safe string like "dX3...:APA91b...". Installation IDs are 22 characters.
export function isPlausibleFcmToken(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 100 && value.length <= 4096 && /^[A-Za-z0-9_:\-.]+$/.test(value);
}

export function orderSummary(order: Record<string, unknown>): string {
  const parts = [String(order.order_type || 'Order')];
  const pages = Number(order.pages), copies = Number(order.copies);
  if (pages > 0) parts.push(`${pages} page${pages === 1 ? '' : 's'}${copies > 1 ? ' × ' + copies : ''}`);
  const total = Number(order.total_amount);
  if (total > 0) parts.push('TZS ' + Math.round(total).toLocaleString('en-US'));
  return parts.join(' · ');
}
