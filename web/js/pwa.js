// PWA support: service worker registration, "Install app" prompt, and Web Push subscription.
import { api, publicApi } from './api.js';

let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // we show our own Install button
  deferredPrompt = e;
  window.dispatchEvent(new Event('mfp:installable'));
});
window.addEventListener('appinstalled', () => { deferredPrompt = null; window.dispatchEvent(new Event('mfp:installed')); });

export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
export const canInstall = () => deferredPrompt !== null;

export async function promptInstall() {
  if (!deferredPrompt) return 'unavailable';
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  deferredPrompt = null;
  return outcome; // 'accepted' | 'dismissed'
}

export function registerServiceWorker() {
  // Service workers only run on HTTPS (or http://localhost). On plain http://192.168.x.x they are unavailable.
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker not registered:', e.message));
  });
}

// ---------------- notifications (Web Push) ----------------
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;

function keyToBytes(b64url) {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const raw = atob((b64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Everything the Settings page needs to describe the notification state honestly. */
export async function pushStatus() {
  const out = { supported: pushSupported(), permission: 'Notification' in window ? Notification.permission : 'unsupported', subscribedHere: false, serverEnabled: false, serverSubscriptions: 0 };
  if (!out.supported) return out;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    out.subscribedHere = Boolean(reg && (await reg.pushManager.getSubscription()));
  } catch { /* ignore */ }
  try { const s = await api('/api/push/status'); out.serverEnabled = s.enabled; out.serverSubscriptions = s.subscriptions; } catch { /* offline */ }
  return out;
}

export async function enablePush(deviceId) {
  if (!pushSupported()) throw new Error('This browser does not support notifications here (needs HTTPS and a service worker).');
  const { enabled, publicKey } = await publicApi('/api/push/public-key');
  if (!enabled) throw new Error('The server has no notification keys configured (see docs/pwa.md: npm run vapid).');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notification permission was not granted. Allow notifications for this site in your browser/Android settings and try again.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    try { sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) }); }
    catch (e) { throw new Error(`Could not subscribe to notifications: ${e.message}`); }
  }
  await api('/api/push/subscribe', { method: 'POST', body: { ...sub.toJSON(), ...(deviceId ? { deviceId } : {}) } }); // deviceId links the subscription to ONE registered browser-phone
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && (await reg.pushManager.getSubscription());
  if (!sub) return;
  try { await api('/api/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }); } catch { /* still unsubscribe locally */ }
  await sub.unsubscribe();
}

export const sendTestPush = () => api('/api/push/test', { method: 'POST', body: {} });
