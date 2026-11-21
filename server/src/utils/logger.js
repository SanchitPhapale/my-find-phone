'use strict';
// Tiny structured logger. Sensitive-looking keys are redacted; still never pass secrets in `meta`.
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const threshold = LEVELS[process.env.LOG_LEVEL] || LEVELS.info;
const isProd = process.env.NODE_ENV === 'production';
const REDACT = /pass|token|secret|authorization|cookie|key/i;

function clean(meta) {
  const out = {};
  for (const [k, v] of Object.entries(meta || {})) out[k] = REDACT.test(k) ? '[redacted]' : v;
  return out;
}

function log(level, event, meta) {
  if (LEVELS[level] < threshold) return;
  const m = clean(meta);
  const t = new Date().toISOString();
  const out = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  out(isProd ? JSON.stringify({ t, level, event, ...m }) : `${t} ${level.toUpperCase().padEnd(5)} ${event} ${Object.keys(m).length ? JSON.stringify(m) : ''}`);
}

module.exports = {
  debug: (e, m) => log('debug', e, m),
  info: (e, m) => log('info', e, m),
  warn: (e, m) => log('warn', e, m),
  error: (e, m) => log('error', e, m),
};
