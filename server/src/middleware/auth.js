'use strict';
const jwt = require('jsonwebtoken');
const config = require('../config');
const User = require('../models/User');
const DeviceSession = require('../models/DeviceSession');
const Device = require('../models/Device');
const asyncHandler = require('../utils/asyncHandler');
const { unauthorized } = require('../utils/errors');
const { sha256, safeEqualHex } = require('../utils/crypto');

/** AUTHENTICATION for people (web + Android sign-in): verifies the Bearer access token. */
const requireUser = asyncHandler(async (req, _res, next) => {
  const header = req.get('authorization') || '';
  const m = /^Bearer (.+)$/i.exec(header);
  if (!m) throw unauthorized();
  let payload;
  try {
    payload = jwt.verify(m[1], config.jwtSecret, { algorithms: ['HS256'], issuer: 'my-find-phone' });
  } catch (e) {
    throw unauthorized(e.name === 'TokenExpiredError' ? 'Access token expired' : 'Invalid access token', e.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN');
  }
  if (payload.typ !== 'access') throw unauthorized('Invalid access token', 'INVALID_TOKEN');
  const [user, session] = await Promise.all([
    User.findById(payload.sub).select('+tokenVersion'),
    DeviceSession.exists({ _id: payload.sid, user: payload.sub, revokedAt: null }),
  ]);
  if (!user || user.tokenVersion !== payload.tv || !session) throw unauthorized('Session is no longer valid', 'SESSION_REVOKED');
  req.user = user;
  req.sessionId = String(payload.sid);
  next();
});

/** AUTHENTICATION for an Android device: "Authorization: Device <deviceId>.<deviceSecret>". */
const requireDevice = asyncHandler(async (req, _res, next) => {
  const m = /^Device ([a-f\d]{24})\.([A-Za-z0-9_-]{20,128})$/.exec(req.get('authorization') || '');
  if (!m) throw unauthorized('Device credentials required', 'DEVICE_UNAUTHENTICATED');
  const device = await Device.findOne({ _id: m[1], revokedAt: null }).select('+secretHash');
  if (!device || !safeEqualHex(device.secretHash, sha256(m[2]))) throw unauthorized('Invalid device credentials', 'DEVICE_UNAUTHENTICATED');
  req.device = device;
  next();
});

module.exports = { requireUser, requireDevice };
