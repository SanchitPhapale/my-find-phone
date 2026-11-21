'use strict';
const rateLimit = require('express-rate-limit');
const { tooMany } = require('../utils/errors');

// RATE_LIMIT_MULTIPLIER is for automated tests only (they create many accounts quickly). Leave unset in real use.
const MULT = Math.max(1, Number(process.env.RATE_LIMIT_MULTIPLIER) || 1);

const make = (windowMs, limit) =>
  rateLimit({ windowMs, limit: limit * MULT, standardHeaders: 'draft-7', legacyHeaders: false, handler: (_req, _res, next) => next(tooMany()) });

module.exports = {
  api: make(15 * 60 * 1000, 600), // general API budget per IP
  auth: make(15 * 60 * 1000, 20), // register / login / refresh per IP
  command: make(60 * 1000, 30), // ring / vibrate per IP per minute
  sighting: make(60 * 1000, 40), // Bluetooth sightings relayed by a finder phone (about one every 3 s)
  deviceLink: make(15 * 60 * 1000, 1500), // phones poll every <=25 s
};
