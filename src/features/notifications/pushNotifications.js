import { supabase } from '../../lib/supabase.js';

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

// Shared by the admin and customer flows: asks for permission (from a button press) and returns this browser's FCM token.
async function getDeviceToken() {
  if (!pushSupported()) {
    throw new Error('This browser does not support push notifications. Use Chrome on Android or desktop over HTTPS.');
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    const error = new Error(permission === 'denied'
      ? 'Notifications are blocked in this browser. Allow them in the site settings to get updates.'
      : 'Notification permission was not granted.');
    error.permission = permission;
    throw error;
  }
  const { messaging, vapidKey, messagingSdk } = await loadFirebase();
  const serviceWorkerRegistration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
  await navigator.serviceWorker.ready;
  let token;
  try {
    token = await messagingSdk.getToken(messaging, { vapidKey, serviceWorkerRegistration });
  } catch (error) {
    console.error('FCM getToken failed:', error?.code || error?.name);
    throw new Error('Firebase could not register this device (' + (error?.code || 'unknown error') + ').');
  }
  if (!token) throw new Error('The browser did not provide a push token. Please try again.');
  return token;
}

const CUSTOMER_KEY = 'stationery-order-updates';
const DECLINED_KEY = 'stationery-order-updates-declined';
const readJson = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const writeJson = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is optional */ } };

// Customers who said no (or blocked notifications) are never asked again on this browser.
export function customerPromptAllowed() {
  if (!pushSupported()) return false;
  if (Notification.permission === 'denied') return false;
  return readJson(DECLINED_KEY, false) !== true;
}
export function declineCustomerPrompt() { writeJson(DECLINED_KEY, true); }
export function customerUpdatesOn(reference) { return Boolean(readJson(CUSTOMER_KEY, {})[String(reference).toUpperCase()]); }

export async function isFirebaseConfigured() {
  try {
    const response = await fetch('/api/firebase-config', { cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    return response.ok && data.configured === true;
  } catch { return false; }
}

async function callCustomerFunction(body) {
  const { error } = await supabase.functions.invoke('register-customer-device', { body });
  if (error) {
    let detail = '';
    try { detail = (await error.context?.json?.())?.error || ''; } catch { /* ignore */ }
    throw new Error(detail || 'Could not update your notification setting. Please try again.');
  }
}

// Must be called from a button press. The order is proven with its reference and the phone number used on it.
export async function enableCustomerUpdates({ reference, phone }) {
  let token;
  try { token = await getDeviceToken(); }
  catch (error) { if (error.permission === 'denied') declineCustomerPrompt(); throw error; }
  await callCustomerFunction({ action: 'enable', reference, phone, token, userAgent: navigator.userAgent.slice(0, 500) });
  const saved = readJson(CUSTOMER_KEY, {});
  saved[String(reference).toUpperCase()] = token;
  writeJson(CUSTOMER_KEY, saved);
  return true;
}

export async function disableCustomerUpdates({ reference, phone }) {
  const saved = readJson(CUSTOMER_KEY, {});
  const token = saved[String(reference).toUpperCase()];
  if (token) await callCustomerFunction({ action: 'disable', reference, phone, token });
  delete saved[String(reference).toUpperCase()];
  writeJson(CUSTOMER_KEY, saved);
  return true;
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
