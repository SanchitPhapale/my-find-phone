'use strict';
const LostMode = require('../models/LostMode');
const asyncHandler = require('../utils/asyncHandler');
const v = require('../utils/validate');
const { badRequest } = require('../utils/errors');
const { loadOwnedDevice } = require('../services/deviceAccess');
const { lostModeDto } = require('../services/dto');
const activity = require('../services/activityService');
const sockets = require('../sockets');

exports.list = asyncHandler(async (req, res) => {
  const rows = await LostMode.find({ user: req.user._id, active: true });
  res.json({ lostModes: rows.map((l) => ({ deviceId: String(l.device), ...lostModeDto(l) })) });
});

exports.get = asyncHandler(async (req, res) => {
  const device = await loadOwnedDevice(req.user, req.params.deviceId);
  res.json({ deviceId: String(device._id), lostMode: lostModeDto(await LostMode.findOne({ device: device._id })) });
});

// Requires an explicit confirm:true so a stray request can never activate it by accident.
exports.activate = asyncHandler(async (req, res) => {
  const b = v.object(req.body, {
    confirm: v.boolean(),
    message: v.optional(v.string({ max: 200 }), ''),
    contactPhone: v.optional(v.string({ max: 20, pattern: /^[0-9+()\s-]*$/ }), ''),
  });
  if (b.confirm !== true) throw badRequest('Confirmation required', { confirm: 'must be true' });
  const device = await loadOwnedDevice(req.user, req.params.deviceId);
  const lm = await LostMode.findOneAndUpdate(
    { device: device._id },
    { $set: { user: req.user._id, active: true, message: b.message, contactPhone: b.contactPhone, activatedAt: new Date() }, $unset: { deactivatedAt: '' } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  device.lost = true;
  await device.save();
  await activity.record(req.user._id, 'lostmode.on', { deviceId: device._id, message: device.name });
  sockets.emitToUser(req.user._id, 'device:status', { deviceId: String(device._id), lost: true });
  res.json({ deviceId: String(device._id), lostMode: lostModeDto(lm), note: 'The phone learns about Lost Mode the next time it contacts the server.' });
});

exports.deactivate = asyncHandler(async (req, res) => {
  const device = await loadOwnedDevice(req.user, req.params.deviceId);
  const lm = await LostMode.findOneAndUpdate({ device: device._id }, { $set: { active: false, deactivatedAt: new Date() } }, { new: true });
  device.lost = false;
  await device.save();
  await activity.record(req.user._id, 'lostmode.off', { deviceId: device._id, message: device.name });
  sockets.emitToUser(req.user._id, 'device:status', { deviceId: String(device._id), lost: false });
  res.json({ deviceId: String(device._id), lostMode: lostModeDto(lm) });
});
