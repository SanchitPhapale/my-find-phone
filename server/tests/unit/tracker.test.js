'use strict';
// The core of "This phone" (a phone running only the website): what it sends, and when it may say "executed".
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '../../../web/js/tracker.js')).href);

const NOW = 1_800_000_000_000;
function deps(over = {}) {
  const calls = []; const handled = new Set();
  const d = {
    calls, now: () => NOW,
    api: async (method, p, body) => { calls.push({ method, path: p, body }); if (over.apiFail && over.apiFail(p)) { const e = new Error('boom'); e.status = over.status || 500; throw e; } return over.poll && p.includes('poll') ? over.poll : {}; },
    hasHandled: (id) => handled.has(id), markHandled: (id) => handled.add(id),
    alarm: { started: [], stopped: 0, start(s) { this.started.push(s); return over.alarmFailure || null; }, stop() { this.stopped++; } },
    vibrate: () => over.vibrateOk !== false,
  };
  return d;
}
const cmd = (over = {}) => ({ commandId: 'c1', type: 'ring', params: { durationSeconds: 20 }, expiresAt: new Date(NOW + 60000).toISOString(), ...over });
const results = (d) => d.calls.filter((c) => c.path.endsWith('/result')).map((c) => c.body);

test('location sending policy: fresh + accurate + not too frequent', async () => {
  const { shouldSendFix } = await load();
  const base = { fixTimestampMs: NOW - 2000, accuracyM: 12, nowMs: NOW, lastSentMs: NOW - 70000, trackingActive: false };
  assert.equal(shouldSendFix(base), true);
  assert.equal(shouldSendFix({ ...base, lastSentMs: NOW - 20000 }), false); // idle: at most once a minute
  assert.equal(shouldSendFix({ ...base, lastSentMs: NOW - 9000, trackingActive: true }), true); // tracking: ~10 s
  assert.equal(shouldSendFix({ ...base, lastSentMs: NOW - 3000, trackingActive: true }), false);
  assert.equal(shouldSendFix({ ...base, fixTimestampMs: NOW - 300000 }), false); // stale
  assert.equal(shouldSendFix({ ...base, fixTimestampMs: NOW + 600000 }), false); // wrong clock
  assert.equal(shouldSendFix({ ...base, accuracyM: 5000 }), false); // useless accuracy
  assert.equal(shouldSendFix({ ...base, accuracyM: null }), true);
});

test('a browser fix is sent as source "browser" with its real timestamp and accuracy', async () => {
  const { fixToPayload } = await load();
  const p = fixToPayload({ timestamp: NOW, coords: { latitude: 19.9975, longitude: 73.7898, accuracy: 14.5 } });
  assert.deepEqual(p, { lat: 19.9975, lng: 73.7898, recordedAt: new Date(NOW).toISOString(), source: 'browser', accuracyM: 14.5 });
  assert.equal('accuracyM' in fixToPayload({ timestamp: NOW, coords: { latitude: 1, longitude: 2, accuracy: NaN } }), false);
});

test('ring: acknowledged first, "executed" only when the alarm really started', async () => {
  const { handleCommand } = await load();
  const d = deps();
  const r = await handleCommand(cmd(), d);
  assert.equal(r.outcome, 'executed');
  assert.deepEqual(d.calls.map((c) => c.path), ['/api/device-link/commands/c1/ack', '/api/device-link/commands/c1/result']);
  assert.deepEqual(d.alarm.started, [20]);
  assert.deepEqual(results(d), [{ status: 'executed' }]);
});

test('ring while sound is blocked reports FAILED with the reason - never executed', async () => {
  const { handleCommand } = await load();
  const d = deps({ alarmFailure: 'sound is blocked: tap "Enable ringing"' });
  const r = await handleCommand(cmd(), d);
  assert.equal(r.outcome, 'failed');
  assert.deepEqual(results(d), [{ status: 'failed', reason: 'sound is blocked: tap "Enable ringing"' }]);
});

test('if the acknowledgement cannot be sent, nothing is executed and no result is reported', async () => {
  const { handleCommand } = await load();
  const d = deps({ apiFail: (p) => p.endsWith('/ack') });
  const r = await handleCommand(cmd(), d);
  assert.equal(r.outcome, 'ack-failed');
  assert.equal(d.alarm.started.length, 0);
  assert.equal(results(d).length, 0);
});

test('duplicates and expired commands are ignored (replay protection)', async () => {
  const { handleCommand } = await load();
  const d = deps();
  await handleCommand(cmd(), d);
  d.calls.length = 0;
  assert.equal((await handleCommand(cmd(), d)).outcome, 'skipped-duplicate');
  assert.equal(d.calls.length, 0);
  assert.equal((await handleCommand(cmd({ commandId: 'c2', expiresAt: new Date(NOW - 1).toISOString() }), deps())).outcome, 'skipped-expired');
});

test('vibrate: executed only if the browser can vibrate; stop_ring stops the alarm', async () => {
  const { handleCommand } = await load();
  assert.equal((await handleCommand(cmd({ type: 'vibrate', commandId: 'v1' }), deps())).outcome, 'executed');
  const bad = deps({ vibrateOk: false });
  assert.equal((await handleCommand(cmd({ type: 'vibrate', commandId: 'v2' }), bad)).outcome, 'failed');
  assert.match(results(bad)[0].reason, /cannot vibrate/);
  const s = deps();
  assert.equal((await handleCommand(cmd({ type: 'stop_ring', commandId: 's1' }), s)).outcome, 'executed');
  assert.equal(s.alarm.stopped, 1);
  assert.equal((await handleCommand(cmd({ type: 'nonsense', commandId: 'n1' }), deps())).outcome, 'failed');
});

test('a result that cannot be delivered is reported as such (the server will expire the command)', async () => {
  const { handleCommand } = await load();
  const d = deps({ apiFail: (p) => p.endsWith('/result') });
  assert.equal((await handleCommand(cmd(), d)).outcome, 'result-not-sent');
});

test('poll round reports tracking state and handles each command', async () => {
  const { pollOnce } = await load();
  const d = deps({ poll: { commands: [cmd(), cmd({ commandId: 'c9', type: 'vibrate' })], tracking: { active: true, intervalSeconds: 10 }, lostMode: { active: false } } });
  let state = null;
  const out = await pollOnce(d, (s) => { state = s; });
  assert.equal(state.tracking.active, true);
  assert.deepEqual(out.map((o) => o.outcome), ['executed', 'executed']);
});

test('heartbeat includes battery ONLY when the browser really reports it, and never claims Bluetooth', async () => {
  const { buildHeartbeat, describeBrowser } = await load();
  const ua = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36';
  const withBattery = buildHeartbeat({ battery: { level: 0.68, charging: true }, locationPermission: 'granted', userAgent: ua });
  assert.equal(withBattery.batteryLevel, 68); assert.equal(withBattery.charging, true); assert.equal(withBattery.osVersion, 'Android 14');
  assert.equal(withBattery.bleSupported, false); assert.equal(withBattery.bleAdvertising, false);
  const without = buildHeartbeat({ battery: null, locationPermission: 'denied', userAgent: ua });
  assert.equal('batteryLevel' in without, false); // unknown stays unknown
  assert.equal(without.locationPermission, 'denied');
  assert.match(describeBrowser(ua).model, /Chrome 126/);
});
