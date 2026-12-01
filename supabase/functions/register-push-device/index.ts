import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0';

// A real FCM registration token is a long URL-safe string like "dX3...:APA91b...". Installation IDs are 22 characters.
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
const MAX_DEVICES_PER_ADMIN = 10;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return reply(405, { error: 'Method not allowed' });

  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return reply(401, { error: 'Sign in as an administrator first.' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const userClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(jwt);
  if (userError || !userData.user) return reply(401, { error: 'Your administrator session is invalid. Sign in again.' });

  // Same allowlist the admin page uses: only active rows in stationery_admins pass.
  const { data: isAdmin, error: adminError } = await userClient.rpc('is_stationery_admin');
  if (adminError || isAdmin !== true) return reply(403, { error: 'Only an approved Stationery administrator can register a device.' });

  const body = await req.json().catch(() => ({}));
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (!isPlausibleFcmToken(token)) return reply(400, { error: 'Invalid push registration token.' });

  const adminClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const now = new Date().toISOString();
  // Same token = same browser: update it (and re-activate it) instead of adding a duplicate row.
  const { error: saveError } = await adminClient.from('stationery_push_devices').upsert({
    user_id: userData.user.id,
    fcm_token: token,
    token,
    user_agent: typeof body.userAgent === 'string' ? body.userAgent.slice(0, 500) : null,
    active: true,
    last_error: null,
    deactivated_at: null,
    updated_at: now,
    last_seen_at: now
  }, { onConflict: 'token' });
  if (saveError) {
    console.error('Could not save Stationery push device:', saveError.code, saveError.message);
    return reply(500, { error: 'Could not save this device for notifications.' });
  }

  // Keep the table tidy: an admin keeps their newest devices only.
  const { data: mine } = await adminClient.from('stationery_push_devices')
    .select('id').eq('user_id', userData.user.id).order('updated_at', { ascending: false });
  const extra = (mine || []).slice(MAX_DEVICES_PER_ADMIN).map((row: { id: string }) => row.id);
  if (extra.length) await adminClient.from('stationery_push_devices').delete().in('id', extra);

  return reply(200, { success: true });
});
