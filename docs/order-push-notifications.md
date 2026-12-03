# Stationery phone order notifications (Chrome / Android)

This feature adds an optional browser push alert for approved Stationery administrators. It is deliberately separate from customer checkout: the existing `orders` insert remains the source of truth, and Supabase sends the notification asynchronously after an order has been saved. A notification failure cannot cancel or block an order.

## What is included

- Firebase Cloud Messaging (FCM) web push client and root service worker.
- An administrator-only registration Edge Function.
- A separate Edge Function that receives the Supabase order-insert webhook and sends FCM messages.
- A private `stationery_push_devices` table. Browser users have no direct table privileges; trusted Edge Functions use the service role.
- The Admin > Orders & printing panel gets an **Enable phone notifications** control.
- Push messages contain only the order reference, order type, pages/copies and total, never customer names, phone numbers, file names, or document contents.
- Each device is registered with its real FCM registration token (from Firebase `getToken()`), not a Firebase Installation ID.

No changes are made to checkout, pricing, document generation, printing, order statuses, storage, or 48-hour file cleanup.

## 1. Create/configure Firebase

1. Open [Firebase Console](https://console.firebase.google.com/) and create a project (or use an existing project).
2. Add a Web App in Project settings > General.
3. In Project settings > Cloud Messaging, generate a Web Push certificate key pair. Copy the **public VAPID key**.
4. Ensure the Firebase Cloud Messaging API is enabled for the project.
5. In Project settings > General, copy the web app config values.

Add these public web-app values to the Vercel project **Stationery** for **Preview only** while testing (they are already set for the `feature/order-push-notifications` branch). Add them to Production only when you decide to go live:

- `FIREBASE_API_KEY`
- `FIREBASE_AUTH_DOMAIN`
- `FIREBASE_PROJECT_ID`
- `FIREBASE_STORAGE_BUCKET` (optional)
- `FIREBASE_MESSAGING_SENDER_ID`
- `FIREBASE_APP_ID`
- `FIREBASE_VAPID_KEY`

These are Firebase web-app configuration values and the public VAPID key. The `/api/firebase-config` endpoint exposes only these public values to the browser. **Never put a Firebase service-account private key in Vercel client variables or in Git.**

## 2. Create the Firebase server credential

The sender function uses Firebase Cloud Messaging HTTP v1. Create a service-account key in Google Cloud IAM for the same Firebase project and grant the service account permission to send Firebase Cloud Messaging messages (Firebase Cloud Messaging API Admin is an appropriate role). Keep the downloaded JSON private.

In Supabase Dashboard > Edge Functions > Secrets, add:

- `FIREBASE_SERVICE_ACCOUNT_JSON` = the complete service-account JSON, preferably minified to one line.
- `STATIONERY_WEBHOOK_SECRET` = a long random secret of your own choosing (at least 24 characters; shorter values are refused).

Do not commit either value to the repository or put them in Vercel frontend environment variables.

## 3. Create the database table

Run `supabase/stationery-push-notifications.sql` once in Supabase SQL Editor (safe to run again; it also upgrades the earlier installation-ID table).

It creates `stationery_push_devices` (FCM tokens, active flag) and `stationery_push_sent` (one row per announced order, so retries never notify twice). Both are private to the service role. It does not change `orders` or any policy.

## 4. Deploy the Edge Functions

Deploy both function folders from this repository:

- `supabase/functions/register-push-device` (keep JWT verification enabled; this function checks the signed-in user against `is_stationery_admin()`).
- `supabase/functions/notify-new-order` (disable platform JWT verification; it validates the `x-stationery-webhook-secret` header itself).

With the Supabase CLI, from the repository root:

```bash
supabase functions deploy register-push-device
supabase functions deploy notify-new-order --no-verify-jwt
```

The repository includes `supabase/config.toml` with the webhook function's JWT setting. Confirm the setting in the Supabase Dashboard after deployment. Supabase automatically provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions.

## 5. Configure the order webhook

In Supabase Dashboard > Database > Webhooks, create a webhook:

- Name: `stationery-new-order-push`
- Table: `public.orders`
- Event: **INSERT only**
- Type: Supabase Edge Function (or HTTP request)
- Function: `notify-new-order`
- Add HTTP header: `x-stationery-webhook-secret` = the exact same value saved as `STATIONERY_WEBHOOK_SECRET`.

If configuring it as a raw HTTP request, use:

`https://YOUR_PROJECT_REF.supabase.co/functions/v1/notify-new-order`

The webhook runs after the order insert and is asynchronous. Do not add UPDATE events; status changes should not generate new-order alerts.

## 6. Enable it on the Android phone

1. Wait for the Vercel deployment after adding the Firebase web variables.
2. On the Android phone, open the production Stationery website in Chrome over HTTPS.
3. Sign in at `/admin` using the approved administrator account.
4. Open the **Orders & printing** tab and tap **Enable phone notifications**.
5. Choose **Allow** when Chrome asks.
6. Place a small test order from another browser/device. The phone should receive a notification. Tapping it opens the `/admin` Orders page.

The website does not need to remain open after registration. The phone does need an internet connection, and Chrome/site notifications must remain allowed.

## How delivery works

1. A customer order is saved (INSERT into `orders`). Failed or abandoned orders never insert, so they never notify.
2. The Database Webhook calls `notify-new-order` with the secret header. The function re-reads the order from the database, claims the reference in `stationery_push_sent` (exactly once), and loads devices of administrators who are still active in `stationery_admins`.
3. It signs an OAuth2 token from the service account and sends one FCM HTTP v1 data message per device.
4. Tokens that FCM reports as `UNREGISTERED`/invalid are marked inactive and skipped from then on. Registering again re-activates them.
5. The service worker shows the notification even when Chrome is in the background. If the admin page is open it also shows a toast.

## Troubleshooting

- If the admin panel says Firebase is not configured, check all required Vercel variables and redeploy.
- If the browser says notifications are blocked, open Android Settings > Apps > Chrome > Notifications, and also check Chrome > Site settings > Notifications for the Stationery domain.
- If registration fails, confirm the SQL file ran and that both Edge Functions are deployed. The registering account must pass `is_stationery_admin()`.
- If device registration works but no order alert arrives, check the Database Webhook delivery logs and the `notify-new-order` Edge Function logs. Verify the webhook secret matches exactly and that the service-account project ID matches the Firebase project.
- If FCM reports permission errors, check that Firebase Cloud Messaging API is enabled and the service account has permission to send FCM messages.

## Cost and privacy

FCM itself does not charge per push message. Firebase quotas and Google Cloud service conditions still apply. Supabase Edge Function invocations and database webhook activity count toward the existing Supabase project usage.

Only administrators who are signed in and pass the existing admin allowlist can register a device. Device tokens are kept in a private table. The push notification includes only the order reference and order type; open the authenticated admin dashboard to see customer details.

---

## Customer order updates (status-change notifications)

Customers have no accounts, so a browser is linked to **one order**, proven with the order reference **and the phone number used on that order**. After placing an order the customer sees an optional "Notify me" button. The browser only asks for notification permission when that button is pressed. Pressing "No thanks", or blocking notifications, means the customer is never asked again on that browser. "Turn off updates" stops them.

Statuses announced: Printing, Printed, Failed, Ready for collection, Completed, Cancelled. (Pending is the order they just placed.) Messages contain only the order reference and a short sentence, never a name, phone number or price.

### One-time setup

1. **SQL** (Supabase SQL Editor): run `supabase/stationery-customer-notifications.sql`. It adds two private tables only.
2. **Deploy two Edge Functions** from the project root (the folder that contains `supabase/functions`):
   ```
   npx supabase functions deploy register-customer-device --no-verify-jwt --use-api --project-ref njyndkexnqeilgljpmsg
   npx supabase functions deploy notify-order-status --no-verify-jwt --use-api --project-ref njyndkexnqeilgljpmsg
   ```
   and redeploy `notify-new-order` (it now includes the customer name and an order link).
3. **Database Webhook** (Supabase dashboard → Database → Webhooks → Create): table `orders`, event **Update** only, type Supabase Edge Functions → `notify-order-status`, add the HTTP header `x-stationery-webhook-secret` with the same value as the existing `STATIONERY_WEBHOOK_SECRET` secret.
4. No new secrets are needed. The existing `FIREBASE_SERVICE_ACCOUNT_JSON`, `STATIONERY_WEBHOOK_SECRET` and the Vercel `FIREBASE_*` web settings are reused.

### How duplicates are prevented
Each status change gets a key (order reference, old status, new status, minute). The first delivery claims the key in `stationery_push_status_sent`; webhook retries find it taken and do nothing. If Firebase delivers to nobody because of an outage, the claim is released so a retry can send. Tokens Firebase reports as expired are switched off automatically. A change that is already out of date (the status moved on again) is ignored.

### Admin alert
New-order alerts now read `STN-000123 · Customer name · Printing · 10 pages × 2 · TZS 4,000` and open `/admin?order=STN-000123`, which shows the admin list filtered to that order.

### What cannot be verified from code alone
Real delivery needs your Firebase project and a real phone or desktop Chrome. The code paths are tested with a stand-in for Firebase (including a genuinely signed Google login request); the final delivery to a physical device must be checked by you after the setup above. iOS is not supported or tested.
