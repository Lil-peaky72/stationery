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
  const title = String(data.title || 'New Stationery order').slice(0, 100);
  const reference = data.reference ? String(data.reference).slice(0, 40) : '';

  event.waitUntil((async () => {
    await self.registration.showNotification(title, {
      body: String(data.body || 'A new customer order has arrived.').slice(0, 200),
      data: { url: '/admin', reference },
      // Same order = same notification slot, so a duplicate delivery replaces instead of stacking.
      tag: reference ? 'order-' + reference : 'stationery-new-order',
      renotify: false,
      requireInteraction: false
    });
    // Let an open admin page refresh its list.
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    windows.forEach((client) => client.postMessage({ type: 'stationery-new-order', reference }));
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Always the Orders page of this site; the URL from a message is never trusted.
  const target = new URL('/admin', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
        await client.focus();
        if (!client.url.includes('/admin') && 'navigate' in client) await client.navigate(target);
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});
