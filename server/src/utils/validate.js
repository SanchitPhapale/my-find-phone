'use strict';
/**
 * Minimal dependency-free request validation.
 *   const body = v.object(req.body, { name: v.string({ min: 1, max: 60 }), age: v.optional(v.number()) });
 * Unknown keys are dropped. All problems are reported together as a 400.
 */
const { badRequest } = require('./errors');

class FieldError extends Error {}
const fail = (msg) => { throw new FieldError(msg); };

const string = ({ min = 0, max = 1000, pattern, trim = true, lower = false } = {}) => (value) => {
  if (typeof value !== 'string') fail('must be a string');
  let s = trim ? value.trim() : value;
  if (lower) s = s.toLowerCase();
  if (s.length < min) fail(`must be at least ${min} characters`);
  if (s.length > max) fail(`must be at most ${max} characters`);
  if (pattern && !pattern.test(s)) fail('has an invalid format');
  return s;
};

const email = () => (value) => {
  const s = string({ min: 3, max: 254, lower: true })(value);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) fail('must be a valid email address');
  return s;
};

const normalizePhone = (s) => String(s).replace(/[\s().-]/g, '');
const PHONE_RE = /^\+?[1-9]\d{6,14}$/;
const phone = () => (value) => {
  const s = normalizePhone(string({ min: 7, max: 25 })(value));
  if (!PHONE_RE.test(s)) fail('must be a valid phone number (7-15 digits, optional +)');
  return s;
};

const username = () => string({ min: 3, max: 30, lower: true, pattern: /^[a-z0-9_.]+$/ });

// bcrypt only uses the first 72 BYTES, so longer passwords are rejected rather than silently truncated.
const password = ({ min = 10 } = {}) => (value) => {
  if (typeof value !== 'string') fail('must be a string');
  if (value.length < min) fail(`must be at least ${min} characters`);
  if (Buffer.byteLength(value, 'utf8') > 72) fail('must be at most 72 bytes');
  return value;
};

const number = ({ min = -Infinity, max = Infinity, int = false } = {}) => (value) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail('must be a number');
  if (int && !Number.isInteger(value)) fail('must be an integer');
  if (value < min || value > max) fail(`must be between ${min} and ${max}`);
  return value;
};

const boolean = () => (value) => { if (typeof value !== 'boolean') fail('must be true or false'); return value; };
const oneOf = (list) => (value) => { if (!list.includes(value)) fail(`must be one of: ${list.join(', ')}`); return value; };
const objectId = () => (value) => { if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) fail('must be a valid id'); return value; };
const uuid = () => string({ min: 36, max: 36, pattern: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i });
const isoDate = ({ maxFutureMs = 5 * 60 * 1000 } = {}) => (value) => {
  if (typeof value !== 'string' && typeof value !== 'number') fail('must be a date');
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) fail('must be a valid date');
  if (d.getTime() > Date.now() + maxFutureMs) fail('must not be in the future');
  if (d.getTime() < Date.now() - 400 * 24 * 3600 * 1000) fail('is too old');
  return d;
};
const optional = (rule, fallback) => (value) => (value === undefined || value === null ? { __optional: true, fallback } : rule(value));

function object(input, shape) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw badRequest('Request body must be a JSON object');
  const out = {};
  const errors = {};
  for (const [key, rule] of Object.entries(shape)) {
    try {
      const r = rule(input[key]);
      if (r && r.__optional) { if (r.fallback !== undefined) out[key] = r.fallback; }
      else out[key] = r;
    } catch (e) {
      if (!(e instanceof FieldError)) throw e;
      errors[key] = input[key] === undefined || input[key] === null ? 'is required' : e.message;
    }
  }
  if (Object.keys(errors).length) throw badRequest('Some fields are invalid', errors);
  return out;
}

module.exports = { object, string, email, phone, username, password, number, boolean, oneOf, objectId, uuid, isoDate, optional, normalizePhone, PHONE_RE };
