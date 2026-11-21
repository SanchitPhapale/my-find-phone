'use strict';
/**
 * Runs ONE website page script (web/js/pages/<name>.js) against a fake DOM and a fake API whose payloads are built
 * with the real server DTO functions. Prints one JSON line: { thrown, errors, calls }.
 * Used by unit/pages-smoke.test.js, which runs this in a child process with a hard timeout.
 *   node run-page.js <page> [ring|track]
 */
const path = require('path');
const Module = require('module');
const { pathToFileURL } = require('url');

process.env.MONGODB_URI = 'mongodb://localhost/smoke'; process.env.JWT_SECRET = 'smoke-secret-smoke-secret-smoke-secret'; process.env.LOG_LEVEL = 'error';
const realLoad = Module._load;
Module._load = function (req, parent, isMain) { return req === 'dotenv' ? { config() {} } : realLoad.call(this, req, parent, isMain); };
const { deviceDto, commandDto, lostModeDto } = require('../../src/services/dto');
Module._load = realLoad;

const page = process.argv[2];
const scenario = process.argv[3];
const realSetTimeout = setTimeout;
const handlers = new Map();
const elements = new Map();

// Forgiving fake element: any property exists and is callable. Properties that code uses as loop conditions are falsy.
function fake(name) {
  const cache = {};
  return new Proxy(function () {}, {
    get(_t, p) {
      if (p === Symbol.toPrimitive) return () => '';
      if (p === Symbol.iterator) return function* () {};
      if (p === 'then') return undefined;
      if (p === 'length') return 0;
      if (p === 'firstChild' || p === 'lastChild' || p === 'parentNode' || p === 'nextSibling') return null; // else `while (el.firstChild)` never ends
      if (p === 'dataset') return cache.dataset || (cache.dataset = {});
      if (p === 'nodeType') return 1;
      if (p === 'addEventListener') return (type, fn) => handlers.set(`${name}:${type}`, fn);
      if (p === 'querySelectorAll') return () => [];
      if (p === 'children') return [];
      if (p === 'checked' || p === 'hidden' || p === 'disabled') return cache[p] ?? false;
      if (p === 'value') return cache.value ?? '';
      if (p === 'textContent') return cache.textContent ?? '';
      if (p === 'elements') return fake(name + '.elements');
      return cache[p] || (cache[p] = fake(`${name}.${String(p)}`));
    },
    set(_t, p, v) { cache[p] = v; return true; },
    apply() { return fake(name + '()'); },
    has() { return true; },
  });
}
const el = (sel) => { if (!elements.has(sel)) elements.set(sel, fake(sel)); return elements.get(sel); };

const NOW = new Date();
const D = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const raw = {
  _id: { toString: () => D }, name: 'Sam phone', platform: 'android', model: 'Pixel', osVersion: 'Android 14', appVersion: '1.0.0',
  createdAt: NOW, lastSeenAt: NOW, ble: { supported: true, advertiseSupported: true, advertising: true }, locationPermission: 'granted', backgroundLocation: true,
  battery: { level: 68, charging: false, at: NOW }, lastLocation: { lat: 19.9975, lng: 73.7898, accuracyM: 9, recordedAt: NOW, source: 'gps' },
  tracking: { startedAt: NOW, until: new Date(Date.now() + 120000) }, lost: false,
};
const device = { ...deviceDto(raw), id: D, lostMode: lostModeDto(null) };
const command = commandDto({ commandId: 'c-1', device: D, type: 'ring', params: {}, status: 'queued', createdAt: NOW, expiresAt: new Date(Date.now() + 120000), statusHistory: [{ status: 'accepted', at: NOW }, { status: 'queued', at: NOW }] });
const user = { id: 'u1', name: 'Sam', username: 'sam', email: 'sam@example.com', phone: null };
const routes = {
  'POST /api/auth/refresh': { user, accessToken: 'a', refreshToken: 'r2', expiresInSeconds: 900 },
  'GET /api/devices': { devices: [device] },
  [`GET /api/devices/${D}`]: { device, lostMode: lostModeDto(null) },
  [`POST /api/devices/${D}/ring`]: { command, deduplicated: false, deviceOnline: true, note: 'Command queued.' },
  [`GET /api/devices/${D}/commands/c-1`]: { command },
  [`POST /api/devices/${D}/tracking`]: { tracking: device.tracking, deviceOnline: true, note: 'Tracking requested.' },
  [`GET /api/location/${D}`]: { deviceId: D, location: device.lastLocation, kind: 'LIVE', deviceOnline: true, locationPermission: 'granted', tracking: { ...device.tracking, active: true, receivingLive: true, until: new Date(Date.now() + 120000).toISOString() } },
  [`GET /api/location/${D}/history`]: { points: [device.lastLocation, { ...device.lastLocation, lat: 19.997 }] },
  'GET /api/settings': { settings: { proximity: { beep: true, vibrate: true, volume: 0.8 }, locationHistory: true, notifyCommands: true, notifyOffline: false } },
  'GET /api/users/me': { user },
  'GET /api/auth/sessions': { sessions: [{ id: 's1', client: 'Chrome', createdAt: NOW, current: true }] },
  'GET /api/history': { events: [{ id: 'e1', type: 'auth.login', message: 'Signed in', deviceId: null, at: NOW }, { id: 'e2', type: 'command.ring', message: 'queued', deviceId: D, at: NOW }], nextBefore: null },
  [`GET /api/finder/${D}/sighting`]: { deviceId: D, sighting: null },
  'POST /api/devices/register': { device: { ...device, platform: 'pwa', name: 'My phone (website)' }, credentials: { deviceId: D, deviceSecret: 's'.repeat(32) }, ble: {} },
  'POST /api/device-link/heartbeat': { ok: true, lostMode: { active: false }, tracking: { active: true, intervalSeconds: 10 } },
  'GET /api/device-link/commands/poll': () => (pollCount++ === 0
    ? { commands: [{ commandId: 'c-ring', type: 'ring', params: { durationSeconds: 20 }, createdAt: NOW, expiresAt: new Date(Date.now() + 60000).toISOString() }], tracking: { active: true, intervalSeconds: 10 }, lostMode: { active: false } }
    : { commands: [], tracking: { active: true, intervalSeconds: 10 }, lostMode: { active: false } }),
  'POST /api/device-link/commands/c-ring/ack': { commandId: 'c-ring', status: 'acknowledged' },
  'POST /api/device-link/commands/c-ring/result': { commandId: 'c-ring', status: 'failed' },
  'POST /api/device-link/location': { stored: true, updatedLastKnown: true },
  'GET /api/push/status': { enabled: true, subscriptions: 0 },
  'GET /api/push/public-key': { enabled: true, publicKey: 'x' },
};
const calls = [];
const errors = [];
let pollCount = 0;
process.on('unhandledRejection', (e) => errors.push((e && e.stack) || String(e)));
process.on('uncaughtException', (e) => errors.push((e && e.stack) || String(e)));

const store = new Map([['mfp_refresh', 'r1']]);
if (scenario === 'share') store.set('mfp_this_phone', JSON.stringify({ deviceId: D, deviceSecret: 'x'.repeat(32), name: 'Sam phone', registeredAt: new Date().toISOString() }));
const doc = new Proxy(fake('document'), {
  get(t, p) {
    if (p === 'querySelector') return (s) => el(s);
    if (p === 'querySelectorAll') return () => [];
    if (p === 'getElementById') return (s) => el('#' + s);
    if (p === 'createElement' || p === 'createElementNS') return () => fake('created');
    if (p === 'createTextNode') return () => fake('text');
    if (p === 'body') return { dataset: { page: 'smoke' }, append() {}, classList: { add() {} } };
    return t[p];
  },
});
const win = { navigator: { onLine: true, userAgent: 'smoke' }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, matchMedia: () => ({ matches: false }), isSecureContext: true, MFP_CONFIG: { API_BASE_URL: '' }, location: { hostname: 'localhost', port: '4000', pathname: '/x.html', search: '', href: '', replace() {} }, innerWidth: 800 };
Object.assign(globalThis, { document: doc, window: win, location: win.location });
const nav = { onLine: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/126.0.0.0 Mobile Safari/537.36' };
if (scenario === 'share' || scenario === 'viewer') {
  // TEST SCAFFOLDING for the page logic: a position source that behaves like the browser API (not real GPS).
  nav.geolocation = { watchPosition: (ok) => { realSetTimeout(() => ok({ timestamp: Date.now(), coords: { latitude: 19.9975, longitude: 73.7898, accuracy: 12 } }), 5); return 1; }, clearWatch() {} };
  nav.getBattery = async () => ({ level: 0.5, charging: false });
}
Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true });
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), get length() { return store.size; }, key: (i) => [...store.keys()][i] };
globalThis.setInterval = () => 0;
globalThis.setTimeout = (fn, ms, ...a) => (ms && ms > 100 ? 0 : realSetTimeout(fn, ms, ...a));
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url, 'http://localhost:4000');
  const key = `${opts.method || 'GET'} ${u.pathname}`;
  calls.push({ key, headers: opts.headers || {}, body: opts.body });
  let body = routes[key];
  if (typeof body === 'function') body = body();
  if (key.includes('/commands/poll')) await new Promise((r) => realSetTimeout(r, 25));
  if (!body) return { ok: false, status: 404, json: async () => ({ error: { code: 'NOT_FOUND', message: 'no fake route for ' + key } }) };
  return { ok: true, status: 200, json: async () => body };
};

const settle = () => new Promise((r) => realSetTimeout(r, 60));
(async () => {
  let thrown = null;
  try { await import(pathToFileURL(path.join(__dirname, '../../../web/js/pages', page + '.js')).href); } catch (e) { thrown = (e && e.stack) || String(e); }
  await settle(); await settle();
  const info = { hasStart: handlers.has('#tp-start:click'), hasRingHandler: handlers.has('#btn-ring:click'), hasTrackHandler: handlers.has('#trk-5:click') };
  if (scenario === 'ring' && handlers.get('#btn-ring:click')) { calls.length = 0; await handlers.get('#btn-ring:click')({ currentTarget: el('#btn-ring') }); await settle(); await settle(); }
  if (scenario === 'track' && handlers.get('#trk-5:click')) { calls.length = 0; await handlers.get('#trk-5:click')(); await settle(); await settle(); }
  if (scenario === 'register' && handlers.get('#tp-register:click')) { calls.length = 0; await handlers.get('#tp-register:click')({ currentTarget: el('#tp-register') }); await settle(); }
  if (scenario === 'share' && handlers.get('#tp-start:click')) { calls.length = 0; await handlers.get('#tp-start:click')(); await settle(); await settle(); await settle(); }
  if (scenario === 'viewer' && handlers.get('#viewer-toggle:click')) { await handlers.get('#viewer-toggle:click')(); await settle(); }
  info.savedCreds = store.get('mfp_this_phone') || null;
  process.stdout.write('\n@@RESULT@@' + JSON.stringify({ thrown, errors, calls, info, dtoKeys: Object.keys(device), bleKeys: Object.keys(device.ble), cmdKeys: Object.keys(command), trackingActive: device.tracking.active, online: device.online }) + '\n');
  process.exit(0);
})();
