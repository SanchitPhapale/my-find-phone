'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../../src/utils/commandLifecycle');

test('happy path is allowed step by step', () => {
  const path = ['accepted', 'queued', 'delivered', 'acknowledged', 'executed'];
  for (let i = 0; i < path.length - 1; i++) assert.ok(L.canTransition(path[i], path[i + 1]), `${path[i]} -> ${path[i + 1]}`);
});

test('no skipping: queued cannot jump to acknowledged/executed', () => {
  assert.equal(L.canTransition('queued', 'acknowledged'), false);
  assert.equal(L.canTransition('queued', 'executed'), false);
  assert.equal(L.canTransition('delivered', 'executed'), false);
});

test('terminal states are final', () => {
  for (const t of ['executed', 'failed', 'expired']) {
    assert.ok(L.isTerminal(t));
    for (const s of L.STATES) assert.equal(L.canTransition(t, s), false);
  }
});

test('anything pending can expire; a device cannot fail a queued command it never received', () => {
  for (const s of ['accepted', 'queued', 'delivered', 'acknowledged']) assert.ok(L.canTransition(s, 'expired'));
  assert.equal(L.canTransition('queued', 'failed'), false);
});

test('allowedFrom() matches the transition table', () => {
  assert.deepEqual(L.allowedFrom('acknowledged'), ['delivered']);
  assert.deepEqual(L.allowedFrom('executed'), ['acknowledged']);
  assert.deepEqual(L.allowedFrom('failed').sort(), ['acknowledged', 'delivered']);
});

test('every state has a human explanation that never over-claims', () => {
  for (const s of L.STATES) assert.ok(L.describe(s).length > 10);
  assert.match(L.describe('delivered'), /not confirmed/);
  assert.match(L.describe('expired'), /Nothing is known/);
});
