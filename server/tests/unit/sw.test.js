'use strict';
// Runs web/sw.js inside a sandbox with a fake cache + fake network, so the service worker's real logic is tested
// without a browser: precache on install, never touching /api, offline fallback, cache-first assets, push, click.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ORIGIN = 'https://x.test';
const code = fs.readFileSync(path.join(__dirname, '../../../web/sw.js'), 'utf8');
const abs = (u) => new URL(typeof u === 'string' ? u : u.url, ORIGIN + '/sw.js').href;

function makeEnv({ online = true } = {}) {
  const store = new Map(); // cacheName -> Map(url -> response)
  const handlers = {};
  const calls = { shown: [], opened: [] };
  let windows = [];
  const net = { online };
  const mkRes = (url, extra = {}) => ({ ok: true, type: 'basic', url, body: 'net:' + url, clone() { return this; }, ...extra });

  const caches = {
    async open(name) {
      if (!store.has(name)) store.set(name, new Map());
      const m = store.get(name);
      return {
        async addAll(urls) { for (const u of urls) m.set(abs(u), mkRes(abs(u), { body: 'precached:' + u })); },
        async put(req, res) { m.set(abs(req), res); },
      };
    },
    async match(req) { for (const m of store.values()) { const hit = m.get(abs(req).split('?')[0]) || m.get(abs(req)); if (hit) return hit; } return undefined; },
    async keys() { return [...store.keys()]; },
    async delete(name) { return store.delete(name); },
  };
  const self = {
    location: { origin: ORIGIN },
    addEventListener(type, fn) { handlers[type] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {}, matchAll: async () => windows, openWindow: async (u) => { calls.opened.push(u); } },
    registration: { scope: ORIGIN + '/', showNotification: async (title, opts) => { calls.shown.push({ title, opts }); } },
  };
  const sandbox = { self, caches, URL, Promise, setTimeout, clearTimeout, console, fetch: async (req) => { if (!net.online) throw new Error('offline'); return mkRes(abs(req)); } };
  vm.runInNewContext(code, sandbox);

  const run = async (type, event) => {
    const waits = []; let responded;
    event.waitUntil = (p) => waits.push(p);
    event.respondWith = (p) => { responded = Promise.resolve(p); };
    handlers[type](event);
    await Promise.all(waits);
    return responded;
  };
  return { run, caches, store, calls, net, setWindows: (w) => { windows = w; } };
}

const req = (url, extra = {}) => ({ url: ORIGIN + url, method: 'GET', mode: 'no-cors', ...extra });

test('install precaches every file in SHELL', async () => {
  const e = makeEnv();
  await e.run('install', {});
  const cache = [...e.store.values()][0];
  assert.ok(cache.has(ORIGIN + '/offline.html'));
  assert.ok(cache.has(ORIGIN + '/dashboard.html'));
  assert.ok(cache.has(ORIGIN + '/js/api.js'));
  assert.ok(cache.size > 30);
});

test('API, socket.io, health, non-GET and cross-origin requests are never touched by the service worker', async () => {
  const e = makeEnv();
  await e.run('install', {});
  for (const r of [req('/api/devices'), req('/socket.io/?x=1'), req('/health'), req('/js/api.js', { method: 'POST' }), { url: 'https://other.example/x.js', method: 'GET', mode: 'no-cors' }]) {
    assert.equal(await e.run('fetch', { request: r }), undefined, r.url);
  }
});

test('offline navigation: shows the saved page, or offline.html when the page was never saved', async () => {
  const e = makeEnv();
  await e.run('install', {});
  e.net.online = false;
  const saved = await e.run('fetch', { request: req('/dashboard.html', { mode: 'navigate' }) });
  assert.equal(saved.body, 'precached:dashboard.html');
  const unknown = await e.run('fetch', { request: req('/never-saved.html', { mode: 'navigate' }) });
  assert.equal(unknown.body, 'precached:offline.html');
});

test('online navigation uses the network (fresh page)', async () => {
  const e = makeEnv();
  await e.run('install', {});
  const res = await e.run('fetch', { request: req('/dashboard.html', { mode: 'navigate' }) });
  assert.equal(res.body, 'net:' + ORIGIN + '/dashboard.html');
});

test('static assets are served from the cache, also with no internet', async () => {
  const e = makeEnv();
  await e.run('install', {});
  e.net.online = false;
  const res = await e.run('fetch', { request: req('/css/styles.css') });
  assert.equal(res.body, 'precached:css/styles.css');
  await new Promise((r) => setTimeout(r, 10)); // lets the (failed) background refresh settle: it must not raise an unhandled error
});

test('config.js (API address) prefers the network when online, and falls back to the latest saved copy', async () => {
  const e = makeEnv();
  await e.run('install', {});
  assert.equal((await e.run('fetch', { request: req('/config.js') })).body, 'net:' + ORIGIN + '/config.js');
  await new Promise((r) => setTimeout(r, 5)); // the fresh copy is saved in the background
  e.net.online = false;
  assert.equal((await e.run('fetch', { request: req('/config.js') })).body, 'net:' + ORIGIN + '/config.js');
});

test('activate removes old caches of this app only', async () => {
  const e = makeEnv();
  await e.caches.open('mfp-v0-shell'); await e.caches.open('other-app-cache');
  await e.run('install', {});
  await e.run('activate', {});
  const names = await e.caches.keys();
  assert.ok(!names.includes('mfp-v0-shell'));
  assert.ok(names.includes('other-app-cache'));
  assert.ok(names.some((n) => /^mfp-v\d+-shell$/.test(n)));
});

test('push shows a notification with the server text and click target', async () => {
  const e = makeEnv();
  await e.run('push', { data: { json: () => ({ title: 'Sam phone: Ring done', body: 'The phone reported that it carried out "Ring".', tag: 'cmd', url: 'find.html' }) } });
  assert.equal(e.calls.shown.length, 1);
  assert.equal(e.calls.shown[0].title, 'Sam phone: Ring done');
  assert.equal(e.calls.shown[0].opts.data.url, 'find.html');
  assert.equal(e.calls.shown[0].opts.tag, 'cmd');
});

test('push with unreadable payload still shows something instead of failing silently', async () => {
  const e = makeEnv();
  await e.run('push', { data: { json: () => { throw new Error('not json'); }, text: () => 'plain text' } });
  assert.equal(e.calls.shown[0].title, 'My Find Phone');
  assert.equal(e.calls.shown[0].opts.body, 'plain text');
});

test('notification click opens the target page, or focuses an open window', async () => {
  const e = makeEnv();
  let closed = false;
  await e.run('notificationclick', { notification: { close() { closed = true; }, data: { url: 'location.html' } } });
  assert.ok(closed);
  assert.deepEqual(e.calls.opened, [ORIGIN + '/location.html']);

  const e2 = makeEnv(); let focused = false; let navigatedTo = null;
  e2.setWindows([{ focus: async () => { focused = true; }, navigate: async (u) => { navigatedTo = u; } }]);
  await e2.run('notificationclick', { notification: { close() {}, data: { url: 'find.html' } } });
  assert.ok(focused);
  assert.equal(navigatedTo, ORIGIN + '/find.html');
  assert.equal(e2.calls.opened.length, 0);
});
