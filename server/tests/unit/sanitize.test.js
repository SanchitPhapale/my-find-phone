'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { strip, sanitizeMiddleware } = require('../../src/utils/sanitize');

test('strip removes $operators, dotted keys and prototype keys (deeply)', () => {
  const out = strip({ email: { $gt: '' }, ok: 1, 'a.b': 2, nested: { $where: 'x', fine: true }, list: [{ $ne: 1, k: 2 }] });
  assert.deepEqual(out, { email: {}, ok: 1, nested: { fine: true }, list: [{ k: 2 }] });
  const proto = strip(JSON.parse('{"__proto__": {"polluted": true}, "a": 1}'));
  assert.deepEqual(proto, { a: 1 });
  assert.equal({}.polluted, undefined);
});

test('middleware cleans body and query', () => {
  const req = { body: { u: { $gt: '' } }, query: { '$where': '1', ok: 'y' } };
  sanitizeMiddleware(req, {}, () => {});
  assert.deepEqual(req.body, { u: {} });
  assert.deepEqual(req.query, { ok: 'y' });
});
