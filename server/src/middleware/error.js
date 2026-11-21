'use strict';
const config = require('../config');
const logger = require('../utils/logger');
const { ApiError } = require('../utils/errors');

const notFoundHandler = (req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` } });
};

// Maps every known failure type to a safe JSON error. Internal details are hidden in production.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, _next) => {
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'Something went wrong on the server';
  let details;

  if (err instanceof ApiError) ({ status, code, message, details } = err);
  else if (err.type === 'entity.parse.failed') { status = 400; code = 'INVALID_JSON'; message = 'Request body is not valid JSON'; }
  else if (err.type === 'entity.too.large') { status = 413; code = 'PAYLOAD_TOO_LARGE'; message = 'Request body is too large'; }
  else if (err.name === 'CastError') { status = 400; code = 'VALIDATION_ERROR'; message = 'Malformed identifier or value'; }
  else if (err.name === 'ValidationError') { status = 400; code = 'VALIDATION_ERROR'; message = 'Some fields are invalid'; }
  else if (err.code === 11000) { status = 409; code = 'DUPLICATE'; message = 'That value is already in use'; }

  if (status >= 500) logger.error('request.error', { method: req.method, path: req.path, name: err.name, message: err.message, stack: config.isProd ? undefined : err.stack });
  res.status(status).json({ error: { code, message, ...(details ? { details } : {}) } });
};

module.exports = { notFoundHandler, errorHandler };
