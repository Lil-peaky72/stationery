/* Stationery order notifications: service worker.
   It handles FCM data-only web push messages directly (no Firebase code and no
   network request is needed while a notification is being shown), so alerts
   arrive reliably even when Chrome has been in the background for a long time. */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (error) { payload = {}; }
  // FCM delivers our data fields under "data" (also accept a flat payload).
  const data = payload.data || payload || {};
  const isCustomer = data.kind === 'order-status';
  const title = String(data.title || (isCustomer ? 'Stationery order update' : 'New Stationery order')).slice(0, 100);
  const reference = /^[A-Za-z0-9-]{3,40}$/.test(String(data.reference || '')) ? String(data.reference) : '';

  event.waitUntil((async () => {
    await self.registration.showNotification(title, {
      body: String(data.body || (isCustomer ? 'Your order has been updated.' : 'A new customer order has arrived.')).slice(0, 200),
      data: { audience: isCustomer ? 'customer' : 'admin', reference },
      // Same order (and same kind of message) = same notification slot, so a duplicate delivery replaces instead of stacking.
      tag: (isCustomer ? 'status-' : 'order-') + (reference || 'any'),
      renotify: false,
      requireInteraction: false
    });
    // Let an open admin page refresh its list (customers' pages are not told anything).
    if (!isCustomer) {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      windows.forEach((client) => client.postMessage({ type: 'stationery-new-order', reference }));
    }
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // The address is built here from known pieces; a URL carried inside a message is never trusted.
  const info = event.notification.data || {};
  const customer = info.audience === 'customer';
  const target = customer
    ? new URL('/', self.location.origin).href
    : new URL('/admin' + (info.reference ? '?order=' + encodeURIComponent(info.reference) : ''), self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
        await client.focus();
        const onRightPage = customer ? !client.url.includes('/admin') : client.url.includes('/admin');
        if (!onRightPage && 'navigate' in client) await client.navigate(target);
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});
