'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '../../../web/js/alarm.js')).href);

function fakeAudio({ resumes = true } = {}) {
  const log = { oscStarted: 0, oscStopped: 0 };
  class Ctx {
    constructor() { this.state = 'suspended'; this.destination = {}; }
    async resume() { if (resumes) this.state = 'running'; }
    createOscillator() { return { frequency: { value: 0 }, connect: (n) => n, start() { log.oscStarted++; }, stop() { log.oscStopped++; } }; }
    createGain() { return { gain: { value: 0 }, connect() {} }; }
  }
  return { Ctx, log };
}
const timers = () => { const t = { intervals: 0, cleared: 0 }; return { t, timers: { setInterval: () => { t.intervals++; return t.intervals; }, clearInterval: () => { t.cleared++; }, setTimeout: () => 99, clearTimeout: () => {} } }; };

test('before the user taps "Enable ringing" the alarm refuses to claim anything', async () => {
  const { createAlarm } = await load();
  const f = fakeAudio(); const tm = timers(); const vib = [];
  const a = createAlarm({ AudioContextClass: f.Ctx, vibrate: (p) => vib.push(p), timers: tm.timers });
  assert.match(a.start(10), /Enable ringing/);
  assert.equal(f.log.oscStarted, 0); assert.equal(a.isRinging(), false);
});

test('after unlocking, start() really starts sound + vibration and stop() ends them', async () => {
  const { createAlarm } = await load();
  const f = fakeAudio(); const tm = timers(); const vib = [];
  const a = createAlarm({ AudioContextClass: f.Ctx, vibrate: (p) => vib.push(p), timers: tm.timers });
  assert.equal(await a.unlock(), 'running');
  assert.equal(a.start(10), null);
  assert.equal(f.log.oscStarted, 1); assert.equal(a.isRinging(), true); assert.equal(tm.t.intervals, 2);
  a.stop();
  assert.equal(f.log.oscStopped, 1); assert.equal(a.isRinging(), false); assert.deepEqual(vib.at(-1), 0);
});

test('if the browser keeps audio blocked, start() fails honestly; no AudioContext = unsupported', async () => {
  const { createAlarm } = await load();
  const blocked = createAlarm({ AudioContextClass: fakeAudio({ resumes: false }).Ctx, vibrate: () => true, timers: timers().timers });
  assert.equal(await blocked.unlock(), 'suspended');
  assert.match(blocked.start(5), /blocked/);
  const none = createAlarm({ AudioContextClass: undefined, vibrate: () => false, timers: timers().timers });
  assert.equal(await none.unlock(), 'unsupported'); assert.match(none.start(5), /cannot play sound/);
});
