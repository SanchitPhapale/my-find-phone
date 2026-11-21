'use strict';
// Blocks NoSQL operator injection ({"email": {"$gt": ""}}) by dropping keys that start with "$" or contain ".".
function strip(value, depth = 0) {
  if (depth > 10 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => strip(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (k.startsWith('$') || k.includes('.') || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    out[k] = strip(v, depth + 1);
  }
  return out;
}

function sanitizeMiddleware(req, _res, next) {
  if (req.body) req.body = strip(req.body);
  if (req.query) for (const k of Object.keys(req.query)) {
    if (k.startsWith('$') || k.includes('.')) delete req.query[k];
    else req.query[k] = strip(req.query[k]);
  }
  next();
}

module.exports = { strip, sanitizeMiddleware };
