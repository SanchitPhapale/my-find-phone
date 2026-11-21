'use strict';
/**
 * Integration tests: real Express app + real MongoDB.
 * They run only when TEST_MONGODB_URI is set (use a free Atlas cluster or a local MongoDB; the tests create
 * accounts with random names and delete them again at the end through the real "delete account" endpoint).
 *
 *   Windows PowerShell:  $env:TEST_MONGODB_URI="mongodb+srv://..."; npm run test:integration
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const crypto = require('crypto');

const URI = process.env.TEST_MONGODB_URI;
const skip = URI ? false : 'TEST_MONGODB_URI is not set (integration tests need MongoDB)';

process.env.MONGODB_URI = URI || 'mongodb://localhost/unused';
process.env.JWT_SECRET = 'integration-test-secret-integration-test-secret';
process.env.NODE_ENV = 'development';
process.env.SERVE_WEB = 'true';
process.env.LOG_LEVEL = 'error';
process.env.RATE_LIMIT_MULTIPLIER = '100'; // tests create many accounts quickly; real limits stay in place otherwise

let server; let base; let db; let Command; let commands;
const rnd = () => crypto.randomBytes(4).toString('hex');
const PASSWORD = 'correct horse battery staple';

async function call(method, path, { token, body, headers = {}, raw } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* 204 */ }
  return { status: res.status, json, headers: res.headers };
}

async function newUser() {
  const username = 'it_' + rnd();
  const r = await call('POST', '/api/auth/register', { body: { name: 'Test User', username, email: `${username}@example.com`, password: PASSWORD } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return { username, token: r.json.accessToken, refreshToken: r.json.refreshToken };
}

async function newDevice(user) {
  const r = await call('POST', '/api/devices/register', { token: user.token, body: { installId: crypto.randomUUID(), name: 'Test Phone', bleSupported: true, bleAdvertiseSupported: true } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return { id: r.json.credentials.deviceId, auth: `Device ${r.json.credentials.deviceId}.${r.json.credentials.deviceSecret}`, secret: r.json.credentials.deviceSecret };
}

test.before(async () => {
  if (skip) return;
  db = require('../../src/config/db');
  await db.connect(URI);
  Command = require('../../src/models/Command');
  commands = require('../../src/services/commandService');
  const { createApp } = require('../../src/app');
  server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (skip) return;
  await new Promise((r) => server.close(r));
  await db.disconnect();
});

test('GET /health reports the database state', { skip }, async () => {
  const r = await call('GET', '/health');
  assert.equal(r.status, 200);
  assert.equal(r.json.service, 'my-find-phone-api');
  assert.equal(r.json.database, 'connected');
});

test('protected routes reject missing / garbage / foreign tokens', { skip }, async () => {
  for (const path of ['/api/devices', '/api/users/me', '/api/history', '/api/settings', '/api/finder/profiles']) {
    assert.equal((await call('GET', path)).status, 401, path);
    assert.equal((await call('GET', path, { token: 'garbage' })).status, 401, path);
  }
  assert.equal((await call('POST', '/api/devices/507f1f77bcf86cd799439011/ring')).status, 401);
  assert.equal((await call('GET', '/api/device-link/commands/poll', { headers: { Authorization: 'Device x' } })).status, 401);
});

test('registration validates input and rejects duplicates', { skip }, async () => {
  const bad = await call('POST', '/api/auth/register', { body: { name: '', username: 'x', password: 'short' } });
  assert.equal(bad.status, 400);
  assert.ok(bad.json.error.details.password);
  const u = await newUser();
  const dup = await call('POST', '/api/auth/register', { body: { name: 'Again', username: u.username, email: `${u.username}@example.com`, password: PASSWORD } });
  assert.equal(dup.status, 409);
  await call('DELETE', '/api/users/me', { token: u.token, body: { password: PASSWORD } });
});

test('login: wrong password and NoSQL injection are rejected; correct login works', { skip }, async () => {
  const u = await newUser();
  assert.equal((await call('POST', '/api/auth/login', { body: { identifier: u.username, password: 'wrong wrong wrong' } })).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { body: { identifier: { $gt: '' }, password: { $gt: '' } } })).status, 400);
  assert.equal((await call('POST', '/api/auth/login', { raw: '{bad json', headers: { 'Content-Type': 'application/json' } })).status, 400);
  const ok = await call('POST', '/api/auth/login', { body: { identifier: `${u.username}@EXAMPLE.com`, password: PASSWORD } });
  assert.equal(ok.status, 200);
  assert.ok(ok.json.accessToken && ok.json.refreshToken);
  assert.equal(JSON.stringify(ok.json).includes('passwordHash'), false);
  await call('DELETE', '/api/users/me', { token: ok.json.accessToken, body: { password: PASSWORD } });
});

test('refresh tokens rotate and re-use is detected', { skip }, async () => {
  const u = await newUser();
  const r1 = await call('POST', '/api/auth/refresh', { body: { refreshToken: u.refreshToken } });
  assert.equal(r1.status, 200);
  const reuse = await call('POST', '/api/auth/refresh', { body: { refreshToken: u.refreshToken } });
  assert.equal(reuse.status, 401);
  assert.equal(reuse.json.error.code, 'REFRESH_REUSED');
  const afterReuse = await call('POST', '/api/auth/refresh', { body: { refreshToken: r1.json.refreshToken } });
  assert.equal(afterReuse.status, 401); // reuse revoked every session
  const login = await call('POST', '/api/auth/login', { body: { identifier: u.username, password: PASSWORD } });
  await call('DELETE', '/api/users/me', { token: login.json.accessToken, body: { password: PASSWORD } });
});

test('device ownership: another account cannot see, command or locate the phone', { skip }, async () => {
  const owner = await newUser(); const other = await newUser();
  const dev = await newDevice(owner);
  assert.equal((await call('GET', '/api/devices', { token: owner.token })).json.devices.length, 1);
  assert.equal((await call('GET', '/api/devices', { token: other.token })).json.devices.length, 0);
  for (const [m, p] of [['GET', ''], ['POST', '/ring'], ['POST', '/vibrate'], ['GET', '/commands'], ['GET', '/location'], ['GET', '/history']]) {
    const r = await call(m, `/api/devices/${dev.id}${p}`, { token: other.token, body: m === 'POST' ? {} : undefined });
    assert.equal(r.status, 404, `${m} ${p}`);
  }
  assert.equal((await call('GET', `/api/finder/${dev.id}/profile`, { token: other.token })).status, 404);
  assert.equal((await call('POST', `/api/lost-mode/${dev.id}`, { token: other.token, body: { confirm: true } })).status, 404);
  assert.equal((await call('GET', '/api/devices/not-an-id', { token: owner.token })).status, 404);
  for (const u of [owner, other]) await call('DELETE', '/api/users/me', { token: u.token, body: { password: PASSWORD } });
});

test('command lifecycle: queued -> delivered -> acknowledged -> executed, with idempotency', { skip }, async () => {
  const u = await newUser(); const dev = await newDevice(u);
  const key = 'idem-' + rnd() + rnd();
  const ring = await call('POST', `/api/devices/${dev.id}/ring`, { token: u.token, body: {}, headers: { 'Idempotency-Key': key } });
  assert.equal(ring.status, 202);
  assert.equal(ring.json.command.status, 'queued');
  const again = await call('POST', `/api/devices/${dev.id}/ring`, { token: u.token, body: {}, headers: { 'Idempotency-Key': key } });
  assert.equal(again.json.command.id, ring.json.command.id);
  assert.equal(again.json.deduplicated, true);

  const id = ring.json.command.id;
  assert.equal((await call('POST', `/api/device-link/commands/${id}/ack`, { headers: { Authorization: 'Device ' + dev.id + '.' + 'x'.repeat(30) } })).status, 401); // wrong secret
  assert.equal((await call('POST', `/api/device-link/commands/${id}/result`, { headers: { Authorization: dev.auth }, body: { status: 'executed' } })).status, 409); // cannot skip ack

  const poll = await call('GET', '/api/device-link/commands/poll?wait=0', { headers: { Authorization: dev.auth } });
  assert.equal(poll.status, 200);
  assert.equal(poll.json.commands[0].commandId, id);
  assert.equal((await call('GET', `/api/devices/${dev.id}/commands/${id}`, { token: u.token })).json.command.status, 'delivered');

  assert.equal((await call('POST', `/api/device-link/commands/${id}/ack`, { headers: { Authorization: dev.auth } })).json.status, 'acknowledged');
  assert.equal((await call('POST', `/api/device-link/commands/${id}/result`, { headers: { Authorization: dev.auth }, body: { status: 'executed' } })).json.status, 'executed');
  const final = (await call('GET', `/api/devices/${dev.id}/commands/${id}`, { token: u.token })).json.command;
  assert.deepEqual(final.history.map((h) => h.status), ['accepted', 'queued', 'delivered', 'acknowledged', 'executed']);
  assert.equal((await call('GET', '/api/device-link/commands/poll?wait=0', { headers: { Authorization: dev.auth } })).json.commands.length, 0);
  await call('DELETE', '/api/users/me', { token: u.token, body: { password: PASSWORD } });
});

test('commands expire and an expired command cannot be acknowledged', { skip }, async () => {
  const u = await newUser(); const dev = await newDevice(u);
  const ring = await call('POST', `/api/devices/${dev.id}/ring`, { token: u.token, body: {} });
  const id = ring.json.command.id;
  await Command.updateOne({ commandId: id }, { expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await call('GET', '/api/device-link/commands/poll?wait=0', { headers: { Authorization: dev.auth } })).json.commands.length, 0); // not delivered once expired
  await commands.expireStale();
  assert.equal((await call('GET', `/api/devices/${dev.id}/commands/${id}`, { token: u.token })).json.command.status, 'expired');
  const ack = await call('POST', `/api/device-link/commands/${id}/ack`, { headers: { Authorization: dev.auth } });
  assert.equal(ack.status, 409);
  await call('DELETE', '/api/users/me', { token: u.token, body: { password: PASSWORD } });
});

test('removed (revoked) phone can no longer authenticate', { skip }, async () => {
  const u = await newUser(); const dev = await newDevice(u);
  assert.equal((await call('GET', '/api/device-link/commands/poll?wait=0', { headers: { Authorization: dev.auth } })).status, 200);
  assert.equal((await call('DELETE', `/api/devices/${dev.id}`, { token: u.token })).status, 204);
  assert.equal((await call('GET', '/api/device-link/commands/poll?wait=0', { headers: { Authorization: dev.auth } })).status, 401);
  await call('DELETE', '/api/users/me', { token: u.token, body: { password: PASSWORD } });
});

test('location: validated, labelled LAST_KNOWN / NONE, private to the owner', { skip }, async () => {
  const u = await newUser(); const other = await newUser(); const dev = await newDevice(u);
  assert.equal((await call('GET', `/api/location/${dev.id}`, { token: u.token })).json.kind, 'NONE');
  const bad = await call('POST', '/api/device-link/location', { headers: { Authorization: dev.auth }, body: { lat: 123, lng: 0, recordedAt: new Date().toISOString() } });
  assert.equal(bad.status, 400);
  const old = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  assert.equal((await call('POST', '/api/device-link/location', { headers: { Authorization: dev.auth }, body: { lat: 19.99, lng: 73.78, accuracyM: 12, recordedAt: old, source: 'gps' } })).status, 201);
  const got = await call('GET', `/api/location/${dev.id}`, { token: u.token });
  assert.equal(got.json.kind, 'LAST_KNOWN');
  assert.equal(got.json.location.lat, 19.99);
  assert.equal((await call('GET', `/api/location/${dev.id}`, { token: other.token })).status, 404);
  for (const x of [u, other]) await call('DELETE', '/api/users/me', { token: x.token, body: { password: PASSWORD } });
});

test('Lost Mode needs explicit confirmation', { skip }, async () => {
  const u = await newUser(); const dev = await newDevice(u);
  assert.equal((await call('POST', `/api/lost-mode/${dev.id}`, { token: u.token, body: {} })).status, 400);
  assert.equal((await call('POST', `/api/lost-mode/${dev.id}`, { token: u.token, body: { confirm: false } })).status, 400);
  const on = await call('POST', `/api/lost-mode/${dev.id}`, { token: u.token, body: { confirm: true, message: 'Call me', contactPhone: '+911234567890' } });
  assert.equal(on.status, 200);
  const poll = await call('GET', '/api/device-link/commands/poll?wait=0', { headers: { Authorization: dev.auth } });
  assert.equal(poll.json.lostMode.active, true);
  await call('DELETE', '/api/users/me', { token: u.token, body: { password: PASSWORD } });
});

test('CORS: unknown origins get no CORS headers, localhost dev origin does', { skip }, async () => {
  const evil = await call('GET', '/health', { headers: { Origin: 'https://evil.example' } });
  assert.equal(evil.headers.get('access-control-allow-origin'), null);
  const local = await call('GET', '/health', { headers: { Origin: 'http://localhost:5500' } });
  assert.equal(local.headers.get('access-control-allow-origin'), 'http://localhost:5500');
});

test('unknown API routes return JSON 404', { skip }, async () => {
  const r = await call('GET', '/api/nope');
  assert.equal(r.status, 404);
  assert.equal(r.json.error.code, 'NOT_FOUND');
});

// ------------------------------------------------------------------ live tracking, push, settings, PWA files (v1.1)
test('live tracking: owner-only, validated, delivered to the phone through poll, and "receivingLive" needs a fresh fix', { skip }, async () => {
  const u = await newUser(); const other = await newUser(); const dev = await newDevice(u);
  assert.equal((await call('POST', `/api/devices/${dev.id}/tracking`, { token: other.token, body: {} })).status, 404);
  assert.equal((await call('POST', `/api/devices/${dev.id}/tracking`, { token: u.token, body: { durationSeconds: 5 } })).status, 400); // below minimum
  const start = await call('POST', `/api/devices/${dev.id}/tracking`, { token: u.token, body: { durationSeconds: 120 } });
  assert.equal(start.status, 200);
  assert.equal(start.json.tracking.active, true);
  assert.equal(start.json.tracking.receivingLive, false); // no fresh fix yet: must NOT claim live

  const poll = await call('GET', '/api/device-link/commands/poll?wait=0', { headers: { Authorization: dev.auth } });
  assert.equal(poll.json.tracking.active, true);
  assert.equal(poll.json.tracking.intervalSeconds, 10);

  const fix = await call('POST', '/api/device-link/location', { headers: { Authorization: dev.auth }, body: { lat: 19.9975, lng: 73.7898, accuracyM: 8, recordedAt: new Date().toISOString(), source: 'gps' } });
  assert.equal(fix.status, 201);
  const loc = await call('GET', `/api/location/${dev.id}`, { token: u.token });
  assert.equal(loc.json.tracking.active, true);
  assert.equal(loc.json.tracking.receivingLive, true);
  assert.equal(loc.json.kind, 'LIVE'); // phone just contacted the server and the fix is fresh

  assert.equal((await call('DELETE', `/api/devices/${dev.id}/tracking`, { token: other.token })).status, 404);
  assert.equal((await call('DELETE', `/api/devices/${dev.id}/tracking`, { token: u.token })).json.tracking.active, false);
  assert.equal((await call('GET', '/api/device-link/commands/poll?wait=0', { headers: { Authorization: dev.auth } })).json.tracking.active, false);
  for (const x of [u, other]) await call('DELETE', '/api/users/me', { token: x.token, body: { password: PASSWORD } });
});

test('heartbeat accepts approximate permission + background flag and the website API reports them', { skip }, async () => {
  const u = await newUser(); const dev = await newDevice(u);
  const hb = await call('POST', '/api/device-link/heartbeat', { headers: { Authorization: dev.auth }, body: { batteryLevel: 71.4, charging: false, locationPermission: 'approximate', backgroundLocation: false, bleSupported: true, bleAdvertising: true } });
  assert.equal(hb.status, 200);
  const d = (await call('GET', `/api/devices/${dev.id}`, { token: u.token })).json.device;
  assert.equal(d.locationPermission, 'approximate');
  assert.equal(d.backgroundLocation, false);
  assert.equal(d.battery.level, 71);
  assert.equal(d.online, true);
  assert.equal((await call('POST', '/api/device-link/heartbeat', { headers: { Authorization: dev.auth }, body: { locationPermission: 'whatever' } })).status, 400);
  await call('DELETE', '/api/users/me', { token: u.token, body: { password: PASSWORD } });
});

test('push endpoints: public key is public; subscribe/test need sign-in; settings flags persist', { skip }, async () => {
  const pk = await call('GET', '/api/push/public-key');
  assert.equal(pk.status, 200);
  assert.equal(typeof pk.json.enabled, 'boolean');
  assert.equal((await call('GET', '/api/push/status')).status, 401);
  assert.equal((await call('POST', '/api/push/subscribe', { body: {} })).status, 401);
  const u = await newUser();
  const bad = await call('POST', '/api/push/subscribe', { token: u.token, body: { endpoint: 'http://insecure.example/x', keys: {} } });
  assert.equal(bad.status, 400); // invalid (or push not configured) - never 201
  const st = await call('PUT', '/api/settings', { token: u.token, body: { notifyCommands: false, notifyOffline: true } });
  assert.equal(st.json.settings.notifyCommands, false);
  assert.equal(st.json.settings.notifyOffline, true);
  assert.equal((await call('GET', '/api/settings', { token: u.token })).json.settings.notifyOffline, true);
  await call('DELETE', '/api/users/me', { token: u.token, body: { password: PASSWORD } });
});

test('the server serves the website and PWA files with the right headers', { skip }, async () => {
  const sw = await fetch(base + '/sw.js');
  assert.equal(sw.status, 200);
  assert.match(sw.headers.get('content-type'), /javascript/);
  assert.match(sw.headers.get('cache-control'), /no-cache/); // a stale service worker would trap phones on old code
  const mf = await fetch(base + '/manifest.webmanifest');
  assert.equal(mf.status, 200);
  assert.match(mf.headers.get('content-type'), /manifest\+json/);
  assert.equal((await mf.json()).name, 'My Find Phone');
  const page = await fetch(base + '/index.html');
  assert.equal(page.status, 200);
  const csp = page.headers.get('content-security-policy');
  assert.match(csp, /worker-src 'self'/);
  assert.match(csp, /tile\.openstreetmap\.org/);
  assert.equal((await fetch(base + '/offline.html')).status, 200);
  assert.equal((await fetch(base + '/assets/icons/icon-512.png')).status, 200);
});

// ------------------------------------------------------------------ website phones (PWA devices), Bluetooth relay, browser location
test('a website phone registers as platform "pwa", has no Bluetooth, and its browser position is labelled "browser"', { skip }, async () => {
  const u = await newUser();
  const r = await call('POST', '/api/devices/register', { token: u.token, body: { platform: 'pwa', installId: crypto.randomUUID(), name: 'Website phone', bleSupported: true, bleAdvertiseSupported: true } });
  assert.equal(r.status, 201);
  assert.equal(r.json.device.platform, 'pwa');
  assert.equal(r.json.device.ble.supported, false); // a browser cannot do Bluetooth finding, whatever the client claims
  const auth = `Device ${r.json.credentials.deviceId}.${r.json.credentials.deviceSecret}`;
  const fix = await call('POST', '/api/device-link/location', { headers: { Authorization: auth }, body: { lat: 19.9975, lng: 73.7898, accuracyM: 14, recordedAt: new Date().toISOString(), source: 'browser' } });
  assert.equal(fix.status, 201);
  const loc = await call('GET', `/api/location/${r.json.credentials.deviceId}`, { token: u.token });
  assert.equal(loc.json.location.source, 'browser');
  assert.equal((await call('POST', '/api/devices/register', { token: u.token, body: { platform: 'ios', installId: crypto.randomUUID(), name: 'x' } })).status, 400);
  await call('DELETE', '/api/users/me', { token: u.token, body: { password: PASSWORD } });
});

test('Bluetooth sightings relayed by a finder phone: owner only, validated, fresh-only, never invented', { skip }, async () => {
  const u = await newUser(); const other = await newUser(); const dev = await newDevice(u);
  assert.equal((await call('GET', `/api/finder/${dev.id}/sighting`, { token: u.token })).json.sighting, null); // nothing relayed yet
  assert.equal((await call('POST', `/api/finder/${dev.id}/sightings`, { token: other.token, body: { rssi: -60, state: 'CLOSE' } })).status, 404);
  assert.equal((await call('POST', `/api/finder/${dev.id}/sightings`, { token: u.token, body: { rssi: -10, state: 'CLOSE' } })).status, 400);
  assert.equal((await call('POST', `/api/finder/${dev.id}/sightings`, { token: u.token, body: { rssi: -60, state: 'NO_SIGNAL' } })).status, 400);
  assert.equal((await call('POST', `/api/finder/${dev.id}/sightings`, { token: u.token, body: { rssi: -58, state: 'CLOSE', finderName: 'Pixel' } })).status, 201);
  const got = (await call('GET', `/api/finder/${dev.id}/sighting`, { token: u.token })).json.sighting;
  assert.equal(got.state, 'CLOSE'); assert.equal(got.rssi, -58); assert.ok(got.ageSeconds <= 3);
  assert.equal((await call('GET', `/api/finder/${dev.id}/sighting`, { token: other.token })).status, 404);
  assert.equal((await call('GET', `/api/finder/${dev.id}/sighting`)).status, 401);
  for (const x of [u, other]) await call('DELETE', '/api/users/me', { token: x.token, body: { password: PASSWORD } });
});

test('a push subscription can only be linked to the caller\'s OWN phone', { skip }, async () => {
  const u = await newUser(); const other = await newUser(); const dev = await newDevice(u);
  const sub = { endpoint: 'https://push.example.com/abcdefghijklmnopqrstuvwxyz', keys: { p256dh: 'x'.repeat(30), auth: 'y'.repeat(12) } };
  const r = await call('POST', '/api/push/subscribe', { token: other.token, body: { ...sub, deviceId: dev.id } });
  assert.ok([400, 404].includes(r.status), String(r.status)); // 404 (not your phone) when push is configured, 400 when it is not
  assert.notEqual(r.status, 201);
  for (const x of [u, other]) await call('DELETE', '/api/users/me', { token: x.token, body: { password: PASSWORD } });
});
