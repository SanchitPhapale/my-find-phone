'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../src/utils/tracking');
const P = require('../../src/utils/pushPolicy');
const { generateVapidKeys } = require('../../src/utils/vapid');
const { buildConfig } = require('../../src/config/env');

const NOW = Date.parse('2026-11-01T10:00:00Z');

test('tracking is active only until its end time', () => {
  const t = { startedAt: new Date(NOW - 1000), until: new Date(NOW + 60000) };
  assert.equal(T.trackingState(t, NOW).active, true);
  assert.equal(T.trackingState(t, NOW + 61000).active, false);
  assert.equal(T.trackingState(t, NOW + 61000).until, null);
  assert.equal(T.trackingState(null, NOW).active, false);
  assert.equal(T.trackingState({ until: null }, NOW).active, false);
});

test('"receiving live" needs active tracking AND a fresh fix', () => {
  const t = { until: new Date(NOW + 60000) };
  assert.equal(T.isReceivingLive(t, new Date(NOW - 5000), NOW), true);
  assert.equal(T.isReceivingLive(t, new Date(NOW - 120000), NOW), false); // tracking on but phone silent
  assert.equal(T.isReceivingLive(t, null, NOW), false);
  assert.equal(T.isReceivingLive({ until: new Date(NOW - 1) }, new Date(NOW), NOW), false); // fix is fresh but tracking over
});

test('command notifications only describe real outcomes', () => {
  const base = { deviceName: 'Sam phone', type: 'ring' };
  assert.match(P.buildCommandPush({ ...base, status: 'executed' }).title, /Ring done/);
  assert.match(P.buildCommandPush({ ...base, status: 'failed', failureReason: 'no sound' }).body, /no sound/);
  assert.match(P.buildCommandPush({ ...base, status: 'expired' }).body, /nothing happened/);
  assert.equal(P.buildCommandPush({ ...base, status: 'queued' }), null);
  assert.equal(P.buildCommandPush({ ...base, status: 'delivered' }), null);
  assert.equal(P.buildCommandPush({ ...base, type: 'stop_ring', status: 'executed' }), null);
  assert.ok(P.buildCommandPush({ ...base, type: 'stop_ring', status: 'failed' }));
});

test('who wants which notification', () => {
  assert.equal(P.wants(undefined, 'commands'), true); // default on
  assert.equal(P.wants({ commands: false }, 'commands'), false);
  assert.equal(P.wants(undefined, 'offline'), false); // default off
  assert.equal(P.wants({ offline: true }, 'offline'), true);
  assert.equal(P.wants({ commands: true, offline: true }, 'nonsense'), false);
});

test('stale subscription detection', () => {
  assert.equal(P.isStaleSubscriptionError({ statusCode: 410 }), true);
  assert.equal(P.isStaleSubscriptionError({ statusCode: 404 }), true);
  assert.equal(P.isStaleSubscriptionError({ statusCode: 500 }), false);
  assert.equal(P.isStaleSubscriptionError(null), false);
});

test('VAPID key generation gives a 65-byte public and 32-byte private key', () => {
  const k = generateVapidKeys();
  assert.equal(Buffer.from(k.publicKey, 'base64url').length, 65);
  assert.equal(Buffer.from(k.publicKey, 'base64url')[0], 4);
  assert.equal(Buffer.from(k.privateKey, 'base64url').length, 32);
  assert.notEqual(generateVapidKeys().publicKey, k.publicKey);
});

test('config: push is enabled only with a complete, valid VAPID setup', () => {
  const k = generateVapidKeys();
  const base = { MONGODB_URI: 'mongodb://localhost/x', NODE_ENV: 'development' };
  assert.equal(buildConfig(base).pushEnabled, false);
  const ok = buildConfig({ ...base, VAPID_PUBLIC_KEY: k.publicKey, VAPID_PRIVATE_KEY: k.privateKey, VAPID_SUBJECT: 'mailto:me@example.com' });
  assert.equal(ok.pushEnabled, true);
  assert.throws(() => buildConfig({ ...base, VAPID_PUBLIC_KEY: k.publicKey }), /together/);
  assert.throws(() => buildConfig({ ...base, VAPID_PUBLIC_KEY: k.publicKey, VAPID_PRIVATE_KEY: k.privateKey, VAPID_SUBJECT: 'me@example.com' }), /VAPID_SUBJECT/);
  assert.throws(() => buildConfig({ ...base, VAPID_PUBLIC_KEY: 'bad', VAPID_PRIVATE_KEY: 'bad', VAPID_SUBJECT: 'mailto:a@b.c' }), /invalid/);
});
