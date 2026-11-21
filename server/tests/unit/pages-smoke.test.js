'use strict';
/**
 * Smoke test for EVERY website page script. Each page runs for real (imports, top-level code, load/render flows,
 * a few button clicks) in its own child process (hard 25 s limit) against a fake DOM and a fake API whose payloads
 * are built with the REAL server DTOs. Catches: use-before-declare, wrong import names, reading fields the server
 * does not send, infinite loops. It does NOT check how pages look (needs a browser).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { spawnSync } = require('child_process');

const helper = path.join(__dirname, '../helpers/run-page.js');
function run(page, scenario) {
  const r = spawnSync(process.execPath, [helper, page, scenario || ''], { encoding: 'utf8', timeout: 25000 });
  assert.equal(r.error, undefined, `page ${page} did not finish in 25 s (${r.error && r.error.message})`);
  const m = r.stdout.split('@@RESULT@@')[1];
  assert.ok(m, `no result from ${page}: ${r.stderr.slice(0, 500)}`);
  return JSON.parse(m);
}
const D = 'aaaaaaaaaaaaaaaaaaaaaaaa';

for (const page of ['index', 'login', 'register', 'help', 'dashboard', 'devices', 'find', 'location', 'lost-mode', 'history', 'settings', 'security', 'radar', 'thisphone']) {
  test(`page script runs without errors: ${page}.js`, () => {
    const r = run(page);
    assert.equal(r.thrown, null, r.thrown);
    assert.deepEqual(r.errors, []);
  });
}

test('dashboard loads the device list from the API', () => {
  assert.ok(run('dashboard').calls.some((c) => c.key === 'GET /api/devices'));
});

test('find page: Ring sends an authenticated, idempotent request and then tracks the command status', () => {
  const r = run('find', 'ring');
  assert.equal(r.info.hasRingHandler, true, 'ring button must have a click handler');
  const ring = r.calls.find((c) => c.key === `POST /api/devices/${D}/ring`);
  assert.ok(ring, 'POST ring was not sent');
  assert.match(ring.headers['Idempotency-Key'], /.{8,}/);
  assert.equal(ring.headers.Authorization, 'Bearer a');
  assert.ok(r.calls.some((c) => c.key === `GET /api/devices/${D}/commands/c-1`), 'status polling did not start');
});

test('location page: loads the position and starting live tracking calls the tracking endpoint', () => {
  const loaded = run('location');
  assert.ok(loaded.calls.some((c) => c.key === `GET /api/location/${D}`));
  const r = run('location', 'track');
  assert.equal(r.info.hasTrackHandler, true);
  const t = r.calls.find((c) => c.key === `POST /api/devices/${D}/tracking`);
  assert.ok(t, 'tracking request not sent');
  assert.equal(JSON.parse(t.body).durationSeconds, 300);
});

test('server DTO shapes carry every field the pages read', () => {
  const r = run('index');
  for (const k of ['id', 'name', 'online', 'lastSeenAt', 'battery', 'ble', 'lastLocation', 'tracking', 'lost', 'locationPermission', 'backgroundLocation', 'registeredAt']) assert.ok(r.dtoKeys.includes(k), k);
  for (const k of ['supported', 'advertiseSupported', 'advertising']) assert.ok(r.bleKeys.includes(k), k);
  for (const k of ['id', 'status', 'meaning', 'history', 'expiresAt', 'type']) assert.ok(r.cmdKeys.includes(k), k);
  assert.equal(r.trackingActive, true);
  assert.equal(r.online, true);
});

test('This phone: connecting registers a BROWSER device (platform pwa) and saves the credentials', () => {
  const r = run('thisphone', 'register');
  const reg = r.calls.find((c) => c.key === 'POST /api/devices/register');
  assert.ok(reg, 'register request not sent');
  const body = JSON.parse(reg.body);
  assert.equal(body.platform, 'pwa');
  assert.match(body.installId, /.{8,}/);
  assert.equal(reg.headers.Authorization, 'Bearer a'); // pairing needs the signed-in owner
  assert.equal(JSON.parse(r.info.savedCreds).deviceId, D);
});

test('This phone: sharing sends heartbeat, real-shaped position (source browser) and polls with DEVICE credentials; a ring that cannot sound is reported FAILED, not executed', () => {
  const r = run('thisphone', 'share');
  assert.equal(r.thrown, null, r.thrown); assert.deepEqual(r.errors, []);
  const auth = 'Device ' + D + '.' + 'x'.repeat(32);
  const hb = r.calls.find((c) => c.key === 'POST /api/device-link/heartbeat');
  assert.ok(hb, 'heartbeat not sent'); assert.equal(hb.headers.Authorization, auth);
  assert.equal(JSON.parse(hb.body).batteryLevel, 50); assert.equal(JSON.parse(hb.body).bleSupported, false);
  const loc = r.calls.find((c) => c.key === 'POST /api/device-link/location');
  assert.ok(loc, 'position not sent'); assert.equal(loc.headers.Authorization, auth);
  const l = JSON.parse(loc.body); assert.equal(l.source, 'browser'); assert.equal(l.lat, 19.9975); assert.equal(l.accuracyM, 12);
  assert.ok(r.calls.some((c) => c.key === 'GET /api/device-link/commands/poll'));
  const keys = r.calls.map((c) => c.key);
  assert.ok(keys.indexOf('POST /api/device-link/commands/c-ring/ack') >= 0, 'ring not acknowledged');
  const res = r.calls.find((c) => c.key === 'POST /api/device-link/commands/c-ring/result');
  assert.ok(res, 'no result reported');
  assert.equal(JSON.parse(res.body).status, 'failed'); // no AudioContext here: must NOT claim the phone rang
  assert.match(JSON.parse(res.body).reason, /cannot play sound/);
  assert.ok(keys.indexOf('POST /api/device-link/commands/c-ring/ack') < keys.indexOf('POST /api/device-link/commands/c-ring/result'));
});

test('Radar: loads device, position, history and the Bluetooth sighting from the API; using your location does not crash', () => {
  const r = run('radar', 'viewer');
  assert.equal(r.thrown, null, r.thrown); assert.deepEqual(r.errors, []);
  for (const k of [`GET /api/devices/${D}`, `GET /api/location/${D}`, `GET /api/location/${D}/history`, `GET /api/finder/${D}/sighting`]) assert.ok(r.calls.some((c) => c.key === k), k);
});
