'use strict';
/**
 * Environment configuration.
 * buildConfig() is a pure function (easy to unit test); config/index.js builds the
 * configuration for the running process from process.env (+ server/.env).
 */
const path = require('path');
const crypto = require('crypto');

class ConfigError extends Error {
  constructor(problems) {
    super('Invalid configuration:\n - ' + problems.join('\n - '));
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

function buildConfig(env) {
  const problems = [];
  const nodeEnv = env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';

  const int = (name, def, min, max) => {
    const raw = env[name];
    if (raw === undefined || raw === '') return def;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < min || n > max) {
      problems.push(`${name} must be an integer between ${min} and ${max}`);
      return def;
    }
    return n;
  };
  const list = (name) =>
    (env[name] || '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);

  const mongoUri = (env.MONGODB_URI || '').trim();
  if (!mongoUri) problems.push('MONGODB_URI is required (see server/.env.example)');
  else if (!/^mongodb(\+srv)?:\/\//.test(mongoUri)) problems.push('MONGODB_URI must start with mongodb:// or mongodb+srv://');

  let jwtSecret = (env.JWT_SECRET || '').trim();
  let jwtSecretIsEphemeral = false;
  if (!jwtSecret) {
    if (isProd) problems.push('JWT_SECRET is required in production');
    else { jwtSecret = crypto.randomBytes(48).toString('hex'); jwtSecretIsEphemeral = true; }
  } else if (jwtSecret.length < 32) {
    problems.push('JWT_SECRET must be at least 32 characters');
  }

  const clientUrls = list('CLIENT_URLS');
  for (const u of clientUrls) {
    try { const p = new URL(u); if (!/^https?:$/.test(p.protocol)) throw new Error(); }
    catch { problems.push(`CLIENT_URLS contains an invalid origin: ${u}`); }
  }

  const vapidPublicKey = (env.VAPID_PUBLIC_KEY || '').trim();
  const vapidPrivateKey = (env.VAPID_PRIVATE_KEY || '').trim();
  const vapidSubject = (env.VAPID_SUBJECT || '').trim();
  if (vapidPublicKey || vapidPrivateKey) {
    if (!vapidPublicKey || !vapidPrivateKey) problems.push('VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must be set together');
    else if (!/^[A-Za-z0-9_-]{80,100}$/.test(vapidPublicKey)) problems.push('VAPID_PUBLIC_KEY looks invalid (generate with: npm run vapid)');
    else if (!/^[A-Za-z0-9_-]{40,50}$/.test(vapidPrivateKey)) problems.push('VAPID_PRIVATE_KEY looks invalid (generate with: npm run vapid)');
    if (!/^(mailto:|https:\/\/)/.test(vapidSubject)) problems.push('VAPID_SUBJECT must start with mailto: or https://');
  }

  const cfg = {
    nodeEnv,
    isProd,
    port: int('PORT', 4000, 1, 65535),
    mongoUri,
    jwtSecret,
    jwtSecretIsEphemeral,
    clientUrls,
    serveWeb: (env.SERVE_WEB || 'true').toLowerCase() !== 'false',
    accessTokenTtlMin: int('ACCESS_TOKEN_TTL_MIN', 15, 1, 120),
    refreshTokenTtlDays: int('REFRESH_TOKEN_TTL_DAYS', 30, 1, 365),
    commandTtlSeconds: int('COMMAND_TTL_SECONDS', 120, 10, 3600),
    deviceOnlineWindowSeconds: int('DEVICE_ONLINE_WINDOW_SECONDS', 60, 20, 600),
    offlineNotifyAfterSeconds: int('OFFLINE_NOTIFY_AFTER_SECONDS', 180, 60, 86400),
    vapidPublicKey,
    vapidPrivateKey,
    vapidSubject,
    pushEnabled: Boolean(vapidPublicKey && vapidPrivateKey && vapidSubject),
    logLevel: env.LOG_LEVEL || 'info',
    trustProxy: isProd ? 1 : false, // Render sits behind one reverse proxy
    webDir: path.resolve(__dirname, '../../../web'),
    version: '1.0.0',
  };
  if (problems.length) throw new ConfigError(problems);
  return cfg;
}

module.exports = { buildConfig, ConfigError };
