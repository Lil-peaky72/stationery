import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0';
import { getGoogleAccessToken, orderSummary, parseServiceAccount, sendToToken, timingSafeEqual } from '../_shared/fcm.ts';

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
    .select('reference, order_type, pages, copies, total_amount').eq('reference', reference).maybeSingle();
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
      body: `${order.reference} · ${orderSummary(order)}`,
      reference: String(order.reference),
      url: '/admin'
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
