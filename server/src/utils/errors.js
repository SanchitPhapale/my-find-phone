'use strict';
class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
const badRequest = (msg, details) => new ApiError(400, 'VALIDATION_ERROR', msg, details);
const unauthorized = (msg = 'Authentication required', code = 'UNAUTHENTICATED') => new ApiError(401, code, msg);
const forbidden = (msg = 'Not allowed') => new ApiError(403, 'FORBIDDEN', msg);
const notFound = (msg = 'Not found') => new ApiError(404, 'NOT_FOUND', msg);
const conflict = (msg, code = 'CONFLICT') => new ApiError(409, code, msg);
const tooMany = (msg = 'Too many requests, slow down') => new ApiError(429, 'RATE_LIMITED', msg);

module.exports = { ApiError, badRequest, unauthorized, forbidden, notFound, conflict, tooMany };
