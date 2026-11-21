'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildConfig, ConfigError } = require('../../src/config/env');

const GOOD = { MONGODB_URI: 'mongodb+srv://u:p@host/db', JWT_SECRET: 'x'.repeat(40), NODE_ENV: 'production' };

test('valid production config', () => {
  const c = buildConfig({ ...GOOD, CLIENT_URLS: 'https://a.example.com/, https://b.example.com' });
  assert.equal(c.port, 4000);
  assert.deepEqual(c.clientUrls, ['https://a.example.com', 'https://b.example.com']);
  assert.equal(c.trustProxy, 1);
});

test('PORT is read from the environment (Render)', () => {
  assert.equal(buildConfig({ ...GOOD, PORT: '10000' }).port, 10000);
});

test('missing MONGODB_URI is reported', () => {
  assert.throws(() => buildConfig({ NODE_ENV: 'development' }), (e) => e instanceof ConfigError && /MONGODB_URI/.test(e.message));
});

test('production requires a strong JWT_SECRET; development generates an ephemeral one', () => {
  assert.throws(() => buildConfig({ MONGODB_URI: GOOD.MONGODB_URI, NODE_ENV: 'production' }), /JWT_SECRET/);
  assert.throws(() => buildConfig({ ...GOOD, JWT_SECRET: 'short' }), /at least 32/);
  const dev = buildConfig({ MONGODB_URI: GOOD.MONGODB_URI });
  assert.ok(dev.jwtSecretIsEphemeral && dev.jwtSecret.length >= 64);
});

test('invalid numbers and origins are rejected', () => {
  assert.throws(() => buildConfig({ ...GOOD, PORT: 'abc' }), /PORT/);
  assert.throws(() => buildConfig({ ...GOOD, CLIENT_URLS: 'not a url' }), /CLIENT_URLS/);
});

test('bad MongoDB scheme is rejected', () => {
  assert.throws(() => buildConfig({ ...GOOD, MONGODB_URI: 'http://x' }), /mongodb/);
});
