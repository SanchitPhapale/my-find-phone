'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ble = require('../../src/utils/bleToken');

// Shared test vector: the Android unit test (BleIdentityTest.kt) must produce the same bytes.
const KEY = Buffer.from(Array.from({ length: 32 }, (_, i) => i)); // 00 01 02 ... 1f

test('token is 8 bytes and deterministic', () => {
  const t = ble.tokenFor(KEY, 1000);
  assert.equal(t.length, 8);
  assert.deepEqual(t, ble.tokenFor(KEY, 1000));
});

test('known-answer vectors (independently computed with Python hmac; keep in sync with Android test)', () => {
  assert.equal(ble.tokenFor(KEY, 1000).toString('hex'), '4111612826b9158e');
  assert.equal(ble.tokenFor(KEY, 5876543).toString('hex'), 'f1ef3db563a10026');
});

test('different windows and different keys give different tokens', () => {
  assert.notDeepEqual(ble.tokenFor(KEY, 1000), ble.tokenFor(KEY, 1001));
  assert.notDeepEqual(ble.tokenFor(KEY, 1000), ble.tokenFor(Buffer.alloc(32, 7), 1000));
});

test('matches() accepts adjacent windows only', () => {
  const now = 1000 * 300 * 1000 + 5000; // inside window 1000
  assert.ok(ble.matches(KEY, ble.tokenFor(KEY, 1000), now));
  assert.ok(ble.matches(KEY, ble.tokenFor(KEY, 999), now));
  assert.ok(ble.matches(KEY, ble.tokenFor(KEY, 1001), now));
  assert.equal(ble.matches(KEY, ble.tokenFor(KEY, 1002), now), false);
  assert.equal(ble.matches(KEY, ble.tokenFor(KEY, 998), now), false);
});

test('matches() rejects wrong length and wrong key', () => {
  const now = 1000 * 300 * 1000;
  assert.equal(ble.matches(KEY, Buffer.alloc(4), now), false);
  assert.equal(ble.matches(Buffer.alloc(32, 9), ble.tokenFor(KEY, 1000), now), false);
});
