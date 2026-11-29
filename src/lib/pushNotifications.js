import { supabase } from './supabase.js';

let firebaseReady;

// Public Firebase web config comes from /api/firebase-config (never any private key).
// The Firebase SDK is loaded only when an administrator presses the button.
async function loadFirebase() {
  if (!firebaseReady) {
    firebaseReady = (async () => {
      const response = await fetch('/api/firebase-config', { cache: 'no-store' });
      const config = await response.json().catch(() => ({}));
      if (!response.ok || !config.configured) {
        throw new Error(config.message || 'Firebase notifications are not configured on the website yet.');
      }
      const [{ initializeApp, getApps, getApp }, messagingSdk] = await Promise.all([
        import('firebase/app'),
        import('firebase/messaging')
      ]);
      if (!(await messagingSdk.isSupported())) throw new Error('This browser does not support web push notifications.');
      const app = getApps().length ? getApp() : initializeApp(config.firebaseConfig);
      return { messaging: messagingSdk.getMessaging(app), vapidKey: config.vapidKey, messagingSdk };
    })().catch((error) => { firebaseReady = null; throw error; });
  }
  return firebaseReady;
}

export function pushSupported() {
  return typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator
    && 'PushManager' in window && window.isSecureContext;
}

// Must be called from a button press: it is what asks Chrome for notification permission.
export async function enableOrderNotifications() {
  if (!pushSupported()) {
    throw new Error('This browser does not support push notifications. Use Chrome on Android over HTTPS.');
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(permission === 'denied'
      ? 'Notifications are blocked in Chrome. Allow them in the site settings, then try again.'
      : 'Notification permission was not granted.');
  }

  const { messaging, vapidKey, messagingSdk } = await loadFirebase();
  const serviceWorkerRegistration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
  await navigator.serviceWorker.ready;

  // getToken() returns the FCM registration token (not a Firebase Installation ID).
  let token;
  try {
    token = await messagingSdk.getToken(messaging, { vapidKey, serviceWorkerRegistration });
  } catch (error) {
    console.error('FCM getToken failed:', error?.code || error?.name);
    throw new Error('Firebase could not register this device (' + (error?.code || 'unknown error') + '). Check the VAPID key and try again.');
  }
  if (!token) throw new Error('Chrome did not provide a push token. Please try again.');

  const { error } = await supabase.functions.invoke('register-push-device', {
    body: { token, userAgent: navigator.userAgent.slice(0, 500) }
  });
  if (error) {
    let detail = '';
    try { detail = (await error.context?.json?.())?.error || ''; } catch { /* ignore */ }
    throw new Error(detail || 'Could not save this phone for order notifications.');
  }
  return true;
}

// Tells the open admin page when the service worker has just shown a new-order alert.
export function onNewOrderAlert(callback) {
  if (!('serviceWorker' in navigator)) return () => {};
  const handler = (event) => { if (event.data?.type === 'stationery-new-order') callback(event.data.reference); };
  navigator.serviceWorker.addEventListener('message', handler);
  return () => navigator.serviceWorker.removeEventListener('message', handler);
}
