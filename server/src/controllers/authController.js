'use strict';
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const DeviceSession = require('../models/DeviceSession');
const asyncHandler = require('../utils/asyncHandler');
const v = require('../utils/validate');
const { badRequest, unauthorized, conflict, notFound } = require('../utils/errors');
const tokens = require('../services/tokenService');
const activity = require('../services/activityService');

const BCRYPT_COST = 12;
// Compared against when the account does not exist, so response time does not reveal which accounts exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_COST);

const clientOf = (req) => (req.get('user-agent') || '').slice(0, 120);
const authResponse = (user, s) => ({ user: user.toPublic(), accessToken: s.accessToken, expiresInSeconds: s.expiresInSeconds, refreshToken: s.refreshToken });

exports.register = asyncHandler(async (req, res) => {
  const b = v.object(req.body, {
    name: v.string({ min: 1, max: 60 }),
    username: v.username(),
    email: v.optional(v.email()),
    phone: v.optional(v.phone()),
    password: v.password(),
  });
  if (!b.email && !b.phone) throw badRequest('Provide an email or a phone number', { email: 'or phone is required' });
  const taken = await User.findOne({ $or: [{ username: b.username }, ...(b.email ? [{ email: b.email }] : []), ...(b.phone ? [{ phone: b.phone }] : [])] }).select('_id');
  if (taken) throw conflict('That username, email or phone number is already registered', 'ACCOUNT_EXISTS');

  const user = await User.create({ name: b.name, username: b.username, email: b.email, phone: b.phone, passwordHash: await bcrypt.hash(b.password, BCRYPT_COST) });
  const s = await tokens.startSession(user, clientOf(req));
  await activity.record(user._id, 'auth.register', { message: 'Account created' });
  res.status(201).json(authResponse(user, s));
});

exports.login = asyncHandler(async (req, res) => {
  const b = v.object(req.body, { identifier: v.string({ min: 3, max: 254 }), password: v.string({ min: 1, max: 200, trim: false }) });
  const id = b.identifier.toLowerCase();
  let query;
  if (id.includes('@')) query = { email: id };
  else if (v.PHONE_RE.test(v.normalizePhone(id))) query = { $or: [{ phone: v.normalizePhone(id) }, { username: id }] };
  else query = { username: id };

  const user = await User.findOne(query).select('+passwordHash +tokenVersion');
  const ok = await bcrypt.compare(b.password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !ok) throw unauthorized('Incorrect username/email/phone or password', 'BAD_CREDENTIALS');

  const s = await tokens.startSession(user, clientOf(req));
  await activity.record(user._id, 'auth.login', { message: 'Signed in' });
  res.json(authResponse(user, s));
});

exports.refresh = asyncHandler(async (req, res) => {
  const b = v.object(req.body, { refreshToken: v.string({ min: 20, max: 200 }) });
  const s = await tokens.rotateSession(User, b.refreshToken, clientOf(req));
  res.json(authResponse(s.user, s));
});

exports.logout = asyncHandler(async (req, res) => {
  const b = v.object(req.body, { refreshToken: v.string({ min: 20, max: 200 }) });
  await tokens.revokeByToken(b.refreshToken);
  await DeviceSession.updateOne({ _id: req.sessionId, user: req.user._id }, { revokedAt: new Date() }); // also kills this access token
  await activity.record(req.user._id, 'auth.logout');
  res.status(204).end();
});

exports.listSessions = asyncHandler(async (req, res) => {
  const rows = await DeviceSession.find({ user: req.user._id, revokedAt: null, expiresAt: { $gt: new Date() } }).sort({ lastUsedAt: -1 }).limit(50);
  res.json({ sessions: rows.map((s) => ({ id: String(s._id), client: s.client, createdAt: s.createdAt, current: String(s._id) === req.sessionId })) });
});

exports.revokeSession = asyncHandler(async (req, res) => {
  v.object({ id: req.params.id }, { id: v.objectId() });
  const r = await DeviceSession.updateOne({ _id: req.params.id, user: req.user._id, revokedAt: null }, { revokedAt: new Date() });
  if (!r.matchedCount) throw notFound('Session not found');
  await activity.record(req.user._id, 'auth.session_revoked');
  res.status(204).end();
});
