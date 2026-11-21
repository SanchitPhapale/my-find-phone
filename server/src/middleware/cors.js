'use strict';
const cors = require('cors');
const config = require('../config');

const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** Is this browser origin allowed? Same-origin and allowlisted origins only (localhost is allowed outside production). */
function isOriginAllowed(origin, host) {
  if (!origin) return true; // Android app, curl, server-to-server: no Origin header
  if (config.clientUrls.includes(origin)) return true;
  if (!config.isProd && LOCAL.test(origin)) return true;
  try { if (host && new URL(origin).host === host) return true; } catch { /* malformed origin */ }
  return false;
}

const corsMiddleware = cors((req, cb) =>
  cb(null, {
    origin: isOriginAllowed(req.get('origin'), req.get('host')),
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    maxAge: 600,
  })
);

module.exports = { corsMiddleware, isOriginAllowed };
