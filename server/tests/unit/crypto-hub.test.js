'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sha256, safeEqualHex, randomToken } = require('../../src/utils/crypto');
const hub = require('../../src/services/deviceHub');

test('safeEqualHex compares hashes correctly', () => {
  assert.ok(safeEqualHex(sha256('a'), sha256('a')));
  assert.equal(safeEqualHex(sha256('a'), sha256('b')), false);
  assert.equal(safeEqualHex('', ''), false);
  assert.equal(safeEqualHex('zz', 'zz'), false);
});

test('randomToken is unique and URL-safe', () => {
  const a = randomToken(32); const b = randomToken(32);
  assert.notEqual(a, b);
  assert.match(a, /^[A-Za-z0-9_-]+$/);
});

test('deviceHub wake / timeout / replace', async () => {
  const w1 = hub.waitForWake('d1', 5000);
  hub.notify('d1');
  assert.equal(await w1.promise, 'wake');

  const w2 = hub.waitForWake('d2', 20);
  assert.equal(await w2.promise, 'timeout');

  const w3 = hub.waitForWake('d3', 5000);
  const w4 = hub.waitForWake('d3', 5000);
  assert.equal(await w3.promise, 'replaced');
  w4.cancel();
  assert.equal(await w4.promise, 'cancelled');
});
