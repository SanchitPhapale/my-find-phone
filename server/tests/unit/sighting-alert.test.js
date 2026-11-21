'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../../src/utils/sighting');
const P = require('../../src/utils/pushPolicy');

const NOW = Date.parse('2026-11-17T10:00:00Z');

test('a Bluetooth sighting counts only while fresh (server clock); stale detection is no detection', () => {
  const fresh = { rssi: -58, state: 'CLOSE', receivedAt: new Date(NOW - 4000) };
  const dto = S.sightingDto(fresh, NOW);
  assert.deepEqual([dto.rssi, dto.state, dto.ageSeconds], [-58, 'CLOSE', 4]);
  assert.equal(S.sightingDto({ ...fresh, receivedAt: new Date(NOW - 16000) }, NOW), null); // older than 15 s
  assert.equal(S.sightingDto(null, NOW), null);
  assert.equal(S.isFresh(undefined, NOW), false);
});

test('only real proximity states can be relayed (NO_SIGNAL is never a sighting)', () => {
  assert.ok(S.STATES.includes('FOUND'));
  assert.equal(S.STATES.includes('NO_SIGNAL'), false);
  assert.equal(S.STATES.includes('RANDOM'), false);
});

test('the alert for a browser phone is honest: it asks the person to open the app, it does not claim a ring', () => {
  const a = P.buildDeviceAlert('ring');
  assert.match(a.body, /Tap to open/);
  assert.doesNotMatch(JSON.stringify(a), /ringing now|has rung|rang/i);
  assert.equal(a.requireInteraction, true);
  assert.ok(Array.isArray(a.vibrate) && a.vibrate.length >= 3);
  assert.equal(a.url, 'thisphone.html');
});
