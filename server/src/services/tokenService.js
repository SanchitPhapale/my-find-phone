'use strict';
const jwt = require('jsonwebtoken');
const config = require('../config');
const DeviceSession = require('../models/DeviceSession');
const { randomToken, sha256 } = require('../utils/crypto');
const { unauthorized } = require('../utils/errors');

const signAccessToken = (user, sessionId) =>
  jwt.sign({ typ: 'access', tv: user.tokenVersion, sid: String(sessionId) }, config.jwtSecret, {
    algorithm: 'HS256',
    issuer: 'my-find-phone',
    subject: String(user._id),
    expiresIn: config.accessTokenTtlMin * 60,
  });

async function startSession(user, client = '') {
  const refreshToken = randomToken(48);
  const session = await DeviceSession.create({
    user: user._id,
    tokenHash: sha256(refreshToken),
    client: String(client).slice(0, 120),
    expiresAt: new Date(Date.now() + config.refreshTokenTtlDays * 24 * 3600 * 1000),
  });
  return { refreshToken, session, accessToken: signAccessToken(user, session._id), expiresInSeconds: config.accessTokenTtlMin * 60 };
}

/** Refresh-token rotation: every refresh issues a new token and revokes the old one. Re-using an old token revokes ALL sessions. */
async function rotateSession(User, presentedToken, client) {
  const session = await DeviceSession.findOne({ tokenHash: sha256(presentedToken) });
  if (!session) throw unauthorized('Invalid refresh token', 'INVALID_REFRESH');
  if (session.revokedAt) {
    await DeviceSession.updateMany({ user: session.user, revokedAt: null }, { revokedAt: new Date() });
    throw unauthorized('Refresh token was already used. All sessions were signed out for safety.', 'REFRESH_REUSED');
  }
  if (session.expiresAt < new Date()) throw unauthorized('Session expired, please sign in again', 'SESSION_EXPIRED');
  const user = await User.findById(session.user).select('+tokenVersion');
  if (!user) throw unauthorized('Invalid refresh token', 'INVALID_REFRESH');
  const next = await startSession(user, client || session.client);
  session.revokedAt = new Date();
  session.replacedBy = next.session._id;
  await session.save();
  return { user, ...next };
}

const revokeByToken = (token) => DeviceSession.updateOne({ tokenHash: sha256(token), revokedAt: null }, { revokedAt: new Date() });

module.exports = { signAccessToken, startSession, rotateSession, revokeByToken };
