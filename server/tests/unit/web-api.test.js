'use strict';
// Tests web/js/api.js (the website's connection to the API) with a fake fetch/localStorage/location.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

const file = pathToFileURL(path.join(__dirname, '../../../web/js/api.js')).href;
let n = 0;

function setup({ hostname = 'app.example.com', port = '', cfg = '', saved = null, routes = {} } = {}) {
  const store = new Map(saved ? [['mfp_api_base', saved]] : []);
  const calls = [];
  const loc = { hostname, port, pathname: '/dashboard.html', search: '?device=1', href: '' };
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), get length() { return store.size; }, key: (i) => [...store.keys()][i] };
  globalThis.location = loc;
  globalThis.window = Object.assign(globalThis, { MFP_CONFIG: { API_BASE_URL: cfg }, location: loc });
  globalThis.window.dispatchEvent = () => true;
  globalThis.fetch = async (url, opts = {}) => {
    const u = new URL(url, 'https://app.example.com');
    const key = `${opts.method || 'GET'} ${u.pathname}`;
    calls.push({ key, url, auth: opts.headers && opts.headers.Authorization, body: opts.body });
    const r = routes[key];
    if (!r) return { ok: false, status: 404, json: async () => ({ error: { code: 'NOT_FOUND', message: 'nope' } }) };
    const out = typeof r === 'function' ? r(opts, calls) : r;
    if (out === 'NETWORK') throw new TypeError('Failed to fetch');
    return { ok: out.status < 400, status: out.status, json: async () => out.body };
  };
  return { store, calls, loc, load: () => import(file + '?t=' + ++n) };
}

const session = (tag) => ({ status: 200, body: { user: { id: '1', name: 'Sam', username: 'sam' }, accessToken: 'access-' + tag, refreshToken: 'refresh-' + tag, expiresInSeconds: 900 } });

test('API address: saved override > config.js > local dev port > same origin', async () => {
  let t = setup({ saved: 'https://saved.example.com', cfg: 'https://cfg.example.com' });
  assert.equal((await t.load()).apiBase(), 'https://saved.example.com');
  t = setup({ cfg: 'https://cfg.example.com/' });
  assert.equal((await t.load()).apiBase(), 'https://cfg.example.com');
  t = setup({ hostname: 'localhost', port: '5500' });
  assert.equal((await t.load()).apiBase(), 'http://localhost:4000'); // VS Code Live Server
  t = setup({ hostname: 'localhost', port: '4000' });
  assert.equal((await t.load()).apiBase(), ''); // served by the API itself
  t = setup({ hostname: 'my-find-phone.onrender.com' });
  assert.equal((await t.load()).apiBase(), '');
});

test('setApiBase validates the address', async () => {
  const t = setup(); const api = await t.load();
  assert.throws(() => api.setApiBase('not a url'));
  assert.throws(() => api.setApiBase('ftp://x.example.com'));
  api.setApiBase('https://ok.example.com/some/path');
  assert.equal(api.apiBase(), 'https://ok.example.com');
});

test('login stores the session; a wrong password surfaces the server message and code', async () => {
  const t = setup({ routes: { 'POST /api/auth/login': (o) => (JSON.parse(o.body).password === 'right' ? session('1') : { status: 401, body: { error: { code: 'BAD_CREDENTIALS', message: 'Incorrect username/email/phone or password' } } }) } });
  const api = await t.load();
  await assert.rejects(() => api.login('sam', 'wrong'), (e) => e.code === 'BAD_CREDENTIALS' && /Incorrect/.test(e.message) && e.status === 401);
  assert.equal(api.isSignedIn(), false);
  const user = await api.login('sam', 'right');
  assert.equal(user.username, 'sam');
  assert.equal(api.isSignedIn(), true);
  assert.equal(t.store.get('mfp_refresh'), 'refresh-1');
});

test('an expired access token is refreshed once and the request is retried', async () => {
  let devices = 0;
  const t = setup({ routes: {
    'POST /api/auth/login': session('1'),
    'POST /api/auth/refresh': session('2'),
    'GET /api/devices': (o) => { devices++; return o.headers.Authorization === 'Bearer access-2' ? { status: 200, body: { devices: [] } } : { status: 401, body: { error: { code: 'TOKEN_EXPIRED', message: 'Access token expired' } } }; },
  } });
  const api = await t.load();
  await api.login('sam', 'x');
  const r = await api.api('/api/devices');
  assert.deepEqual(r, { devices: [] });
  assert.equal(devices, 2);
  assert.equal(t.store.get('mfp_refresh'), 'refresh-2'); // rotated token saved
});

test('parallel requests share ONE refresh (no refresh-token reuse alarm)', async () => {
  let refreshes = 0;
  const t = setup({ routes: {
    'POST /api/auth/refresh': () => { refreshes++; return session('r' + refreshes); },
    'GET /api/devices': (o) => (o.headers.Authorization ? { status: 200, body: { devices: [] } } : { status: 401, body: {} }),
    'GET /api/settings': { status: 200, body: { settings: {} } },
  } });
  t.store.set('mfp_refresh', 'refresh-0');
  const api = await t.load();
  await Promise.all([api.api('/api/devices'), api.api('/api/settings'), api.api('/api/devices')]);
  assert.equal(refreshes, 1);
});

test('a dead session clears saved data and sends the user to login with a safe "next" page', async () => {
  const t = setup({ routes: { 'POST /api/auth/refresh': { status: 401, body: { error: { code: 'REFRESH_REUSED', message: 'x' } } } } });
  t.store.set('mfp_refresh', 'old'); t.store.set('mfp_snap_devices', '{"private":"data"}');
  const api = await t.load();
  await assert.rejects(() => api.api('/api/devices'), (e) => e.status === 401);
  assert.equal(api.isSignedIn(), false);
  assert.equal(t.store.has('mfp_snap_devices'), false); // offline copies of private data are wiped
  assert.equal(t.loc.href, 'login.html?next=' + encodeURIComponent('dashboard.html?device=1'));
});

test('network failure gives a clear NETWORK error (never a fake success)', async () => {
  const t = setup({ routes: { 'POST /api/auth/login': 'NETWORK' } });
  const api = await t.load();
  await assert.rejects(() => api.login('a', 'b'), (e) => e.code === 'NETWORK' && /Cannot reach the server/.test(e.message));
});

test('requests go to the configured API address', async () => {
  const t = setup({ cfg: 'https://api.example.com', routes: { 'POST /api/auth/login': session('1') } });
  await (await t.load()).login('a', 'b');
  assert.equal(t.calls[0].url, 'https://api.example.com/api/auth/login');
});
