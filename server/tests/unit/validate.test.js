'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const v = require('../../src/utils/validate');
const { ApiError } = require('../../src/utils/errors');

test('object() returns cleaned values and drops unknown keys', () => {
  const out = v.object({ name: '  Sam ', extra: 'x' }, { name: v.string({ min: 1, max: 10 }) });
  assert.deepEqual(out, { name: 'Sam' });
});

test('object() reports every invalid field at once', () => {
  assert.throws(() => v.object({ name: '', email: 'nope' }, { name: v.string({ min: 1 }), email: v.email() }), (e) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.status, 400);
    assert.deepEqual(Object.keys(e.details).sort(), ['email', 'name']);
    return true;
  });
});

test('missing required field says "is required"', () => {
  assert.throws(() => v.object({}, { name: v.string() }), (e) => e.details.name === 'is required');
});

test('optional() skips absent values and applies fallbacks', () => {
  assert.deepEqual(v.object({}, { a: v.optional(v.string()), b: v.optional(v.boolean(), false) }), { b: false });
});

test('password rules: min length and 72-byte bcrypt limit', () => {
  assert.throws(() => v.object({ p: 'short' }, { p: v.password() }));
  assert.throws(() => v.object({ p: 'a'.repeat(73) }, { p: v.password() }));
  assert.equal(v.object({ p: 'correct horse battery' }, { p: v.password() }).p, 'correct horse battery');
});

test('phone is normalised and validated', () => {
  assert.equal(v.object({ p: '+91 98765-43210' }, { p: v.phone() }).p, '+919876543210');
  assert.throws(() => v.object({ p: '12' }, { p: v.phone() }));
});

test('objectId rejects malformed ids', () => {
  assert.throws(() => v.object({ id: 'abc' }, { id: v.objectId() }));
  assert.equal(v.object({ id: '507f1f77bcf86cd799439011' }, { id: v.objectId() }).id, '507f1f77bcf86cd799439011');
});

test('number range / integer', () => {
  assert.throws(() => v.object({ n: 200 }, { n: v.number({ min: 0, max: 100 }) }));
  assert.throws(() => v.object({ n: 1.5 }, { n: v.number({ int: true }) }));
  assert.throws(() => v.object({ n: '5' }, { n: v.number() }));
});

test('isoDate rejects far-future and invalid dates', () => {
  assert.throws(() => v.object({ d: '2999-01-01' }, { d: v.isoDate() }));
  assert.throws(() => v.object({ d: 'garbage' }, { d: v.isoDate() }));
  assert.ok(v.object({ d: new Date().toISOString() }, { d: v.isoDate() }).d instanceof Date);
});

test('non-object body is rejected', () => {
  assert.throws(() => v.object(null, {}), ApiError);
  assert.throws(() => v.object([], {}), ApiError);
});
