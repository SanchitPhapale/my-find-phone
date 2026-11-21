'use strict';
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Device = require('../models/Device');
const DeviceSession = require('../models/DeviceSession');
const Location = require('../models/Location');
const Command = require('../models/Command');
const LostMode = require('../models/LostMode');
const ActivityLog = require('../models/ActivityLog');
const asyncHandler = require('../utils/asyncHandler');
const v = require('../utils/validate');
const { unauthorized } = require('../utils/errors');
const activity = require('../services/activityService');

exports.me = asyncHandler(async (req, res) => res.json({ user: req.user.toPublic() }));

exports.updateMe = asyncHandler(async (req, res) => {
  const b = v.object(req.body, { name: v.string({ min: 1, max: 60 }) });
  req.user.name = b.name;
  await req.user.save();
  res.json({ user: req.user.toPublic() });
});

exports.changePassword = asyncHandler(async (req, res) => {
  const b = v.object(req.body, { currentPassword: v.string({ min: 1, max: 200, trim: false }), newPassword: v.password() });
  const user = await User.findById(req.user._id).select('+passwordHash +tokenVersion');
  if (!(await bcrypt.compare(b.currentPassword, user.passwordHash))) throw unauthorized('Current password is incorrect', 'BAD_CREDENTIALS');
  user.passwordHash = await bcrypt.hash(b.newPassword, 12);
  user.tokenVersion += 1; // invalidates every issued access token
  await user.save();
  await DeviceSession.updateMany({ user: user._id, revokedAt: null }, { revokedAt: new Date() }); // sign out everywhere
  await activity.record(user._id, 'auth.password_changed');
  res.status(204).end();
});

// Permanently deletes the account and everything stored about it.
exports.deleteMe = asyncHandler(async (req, res) => {
  const b = v.object(req.body, { password: v.string({ min: 1, max: 200, trim: false }) });
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await bcrypt.compare(b.password, user.passwordHash))) throw unauthorized('Password is incorrect', 'BAD_CREDENTIALS');
  const filter = { user: user._id };
  await Promise.all([Device.deleteMany(filter), DeviceSession.deleteMany(filter), Location.deleteMany(filter), Command.deleteMany(filter), LostMode.deleteMany(filter), ActivityLog.deleteMany(filter)]);
  await User.deleteOne({ _id: user._id });
  res.status(204).end();
});
