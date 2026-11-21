'use strict';
const logger = require('../utils/logger');

// Logs method, path (never the query string or body), status and duration.
module.exports = (req, res, next) => {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    if (req.path === '/health') return;
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    logger.info('http.request', { method: req.method, path: req.path.replace(/[a-f\d]{24}/g, ':id'), status: res.statusCode, ms: Math.round(ms) });
  });
  next();
};
