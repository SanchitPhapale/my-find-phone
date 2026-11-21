/* My Find Phone - service worker (PWA).
 *
 * What it does:  1) keeps the app "shell" (pages, CSS, JS, icons) so the app opens with no internet,
 *                2) shows offline.html when a page cannot be loaded,
 *                3) shows push notifications sent by the server.
 * What it NEVER does: cache API responses (they contain private data) or touch other websites.
 * Bump VERSION whenever you change any file listed in SHELL so phones pick up the new files.
 */
const VERSION = 'mfp-v3';
const SHELL_CACHE = `${VERSION}-shell`;

const SHELL = [
  'index.html', 'login.html', 'register.html', 'dashboard.html', 'devices.html', 'find.html', 'location.html',
  'lost-mode.html', 'history.html', 'settings.html', 'security.html', 'help.html', 'offline.html', 'radar.html', 'thisphone.html',
  'css/styles.css', 'config.js', 'manifest.webmanifest',
  'js/api.js', 'js/shell.js', 'js/ui.js', 'js/proximity.js', 'js/beep.js', 'js/finderView.js', 'js/realtime.js',
  'js/pwa.js', 'js/map.js', 'js/offlineCache.js', 'js/offline-page.js', 'js/geo.js', 'js/tracker.js', 'js/alarm.js', 'js/deviceClient.js', 'js/radarView.js',
  'js/pages/public.js', 'js/pages/help.js', 'js/pages/index.js', 'js/pages/login.js', 'js/pages/register.js', 'js/pages/dashboard.js',
  'js/pages/devices.js', 'js/pages/find.js', 'js/pages/location.js', 'js/pages/lost-mode.js', 'js/pages/history.js',
  'js/pages/settings.js', 'js/pages/security.js', 'js/pages/radar.js', 'js/pages/thisphone.js',
  'assets/logo.svg', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('mfp-') && k !== SHELL_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const NETWORK_FIRST = ['config.js']; // contains the API address: never serve a stale copy when online

function networkFirst(request, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    const fallback = () => caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match('offline.html'));
    const timer = setTimeout(() => { if (!settled) fallback().then((r) => { if (!settled) { settled = true; resolve(r); } }); }, timeoutMs);
    fetch(request).then((res) => {
      clearTimeout(timer);
      if (!settled) { settled = true; resolve(res); }
      if (res.ok && res.type === 'basic') caches.open(SHELL_CACHE).then((c) => c.put(request, res.clone()));
    }).catch(() => { clearTimeout(timer); if (!settled) { settled = true; fallback().then(resolve); } });
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // other sites (API on another host, map tiles) are never touched
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/') || url.pathname === '/health') return;

  if (req.mode === 'navigate') { event.respondWith(networkFirst(req, 4000)); return; }
  if (NETWORK_FIRST.some((n) => url.pathname.endsWith(n))) { event.respondWith(networkFirst(req, 3000)); return; }

  // Static files: serve the saved copy immediately, refresh it in the background.
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      const refresh = fetch(req).then((res) => {
        if (res.ok && res.type === 'basic') caches.open(SHELL_CACHE).then((c) => c.put(req, res.clone()));
        return res;
      });
      if (hit) { refresh.catch(() => {}); return hit; } // background refresh may fail offline: that is fine
      return refresh.catch(() => caches.match('offline.html'));
    })
  );
});

// ---------- notifications ----------
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: 'My Find Phone', body: event.data ? event.data.text() : '' }; }
  event.waitUntil(
    self.registration.showNotification(data.title || 'My Find Phone', {
      body: data.body || '',
      tag: data.tag || 'mfp',
      renotify: true,
      icon: 'assets/icons/icon-192.png',
      badge: 'assets/icons/badge-96.png',
      vibrate: Array.isArray(data.vibrate) ? data.vibrate : undefined, // used by the "your owner is looking for this phone" alert
      requireInteraction: data.requireInteraction === true,
      data: { url: data.url || 'dashboard.html' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || 'dashboard.html', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) { if ('focus' in c) { c.navigate(target).catch(() => {}); return c.focus(); } }
      return self.clients.openWindow(target);
    })
  );
});
