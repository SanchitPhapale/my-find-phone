'use strict';
const crypto = require('crypto');
const Device = require('../models/Device');
const LostMode = require('../models/LostMode');
const Command = require('../models/Command');
const asyncHandler = require('../utils/asyncHandler');
const v = require('../utils/validate');
const { randomToken, sha256 } = require('../utils/crypto');
const { badRequest, notFound } = require('../utils/errors');
const { loadOwnedDevice } = require('../services/deviceAccess');
const { deviceDto, commandDto, lostModeDto } = require('../services/dto');
const commands = require('../services/commandService');
const hub = require('../services/deviceHub');
const sockets = require('../sockets');
const tracking = require('../utils/tracking');
const activity = require('../services/activityService');

const MAX_DEVICES = 10;
const BLE = { companyId: 0xffff, version: 1, windowSeconds: 300 };

/** Called by the Android app while the OWNER is signed in. Returns the device credentials exactly once. */
exports.register = asyncHandler(async (req, res) => {
  const b = v.object(req.body, {
    platform: v.optional(v.oneOf(['android', 'pwa']), 'android'),
    installId: v.string({ min: 8, max: 64, pattern: /^[A-Za-z0-9-]+$/ }),
    name: v.string({ min: 1, max: 60 }),
    model: v.optional(v.string({ max: 80 }), ''),
    osVersion: v.optional(v.string({ max: 40 }), ''),
    appVersion: v.optional(v.string({ max: 40 }), ''),
    bleSupported: v.optional(v.boolean(), false),
    bleAdvertiseSupported: v.optional(v.boolean(), false),
  });
  const secret = randomToken(32);
  const isPwa = b.platform === 'pwa'; // a browser cannot use Bluetooth for finding, whatever the client says
  const fields = { platform: b.platform, name: b.name, model: b.model, osVersion: b.osVersion, appVersion: b.appVersion, ble: { supported: !isPwa && b.bleSupported, advertiseSupported: !isPwa && b.bleAdvertiseSupported, advertising: false } };

  // Same app install registering again (re-login, cleared data): re-pair by issuing NEW credentials.
  let device = await Device.findOne({ user: req.user._id, installId: b.installId, revokedAt: null });
  let created = false;
  if (device) {
    Object.assign(device, fields, { secretHash: sha256(secret), bleKey: crypto.randomBytes(32).toString('base64') });
    await device.save();
  } else {
    if ((await Device.countDocuments({ user: req.user._id, revokedAt: null })) >= MAX_DEVICES) throw badRequest(`You can register at most ${MAX_DEVICES} devices`);
    device = await Device.create({ ...fields, user: req.user._id, installId: b.installId, secretHash: sha256(secret), bleKey: crypto.randomBytes(32).toString('base64') });
    created = true;
  }
  await activity.record(req.user._id, 'device.registered', { deviceId: device._id, message: `${device.name} ${created ? 'registered' : 're-paired'}` });
  const withKey = await Device.findById(device._id).select('+bleKey');
  res.status(created ? 201 : 200).json({
    device: deviceDto(device),
    credentials: { deviceId: String(device._id), deviceSecret: secret }, // shown once; only a hash is stored
    ble: { key: withKey.bleKey, ...BLE },
  });
});

exports.list = asyncHandler(async (req, res) => {
  const devices = await Device.find({ user: req.user._id, revokedAt: null }).sort({ createdAt: -1 });
  const lost = await LostMode.find({ user: req.user._id, active: true });
  const lostMap = new Map(lost.map((l) => [String(l.device), l]));
  res.json({ devices: devices.map((d) => ({ ...deviceDto(d), lostMode: lostModeDto(lostMap.get(String(d._id))) })) });
});

exports.get = asyncHandler(async (req, res) => {
  const device = await loadOwnedDevice(req.user, req.params.id);
  res.json({ device: deviceDto(device), lostMode: lostModeDto(await LostMode.findOne({ device: device._id })) });
});

exports.rename = asyncHandler(async (req, res) => {
  const b = v.object(req.body, { name: v.string({ min: 1, max: 60 }) });
  const device = await loadOwnedDevice(req.user, req.params.id);
  device.name = b.name;
  await device.save();
  await activity.record(req.user._id, 'device.renamed', { deviceId: device._id });
  res.json({ device: deviceDto(device) });
});

// Revoking invalidates the device secret immediately: the phone can no longer talk to the server.
exports.revoke = asyncHandler(async (req, res) => {
  const device = await loadOwnedDevice(req.user, req.params.id);
  device.revokedAt = new Date();
  device.lost = false;
  await device.save();
  await LostMode.updateOne({ device: device._id }, { active: false, deactivatedAt: new Date() });
  await activity.record(req.user._id, 'device.revoked', { deviceId: device._id, message: device.name });
  res.status(204).end();
});

const issue = (type) => asyncHandler(async (req, res) => {
  const b = v.object(req.body || {}, { durationSeconds: v.optional(v.number({ min: 1, max: 120, int: true })) });
  const key = req.get('idempotency-key');
  if (key !== undefined && !/^[A-Za-z0-9_-]{8,80}$/.test(key)) throw badRequest('Idempotency-Key must be 8-80 letters, digits, - or _');
  const device = await loadOwnedDevice(req.user, req.params.id);
  const params = type === 'stop_ring' || b.durationSeconds === undefined ? {} : { durationSeconds: b.durationSeconds };
  const r = await commands.create({ user: req.user, device, type, params, idempotencyKey: key });
  res.status(r.deduplicated ? 200 : 202).json({
    command: commandDto(r.command),
    deduplicated: r.deduplicated,
    deviceOnline: r.deviceOnline,
    note: r.deviceOnline
      ? 'Command queued. It is only confirmed once the phone acknowledges it.'
      : 'This phone has not contacted the server recently. The command is queued and will expire if the phone does not fetch it in time.',
  });
});
exports.ring = issue('ring');
exports.stopRing = issue('stop_ring');
exports.vibrate = issue('vibrate');

exports.listCommands = asyncHandler(async (req, res) => {
  const device = await loadOwnedDevice(req.user, req.params.id);
  const rows = await Command.find({ device: device._id, user: req.user._id }).sort({ createdAt: -1 }).limit(20);
  res.json({ commands: rows.map(commandDto) });
});

exports.getCommand = asyncHandler(async (req, res) => {
  const device = await loadOwnedDevice(req.user, req.params.id);
  const cmd = await Command.findOne({ commandId: String(req.params.commandId), device: device._id, user: req.user._id });
  if (!cmd) throw notFound('Command not found');
  res.json({ command: commandDto(cmd) });
});

// ---- live location tracking: the phone is asked (through its next poll) to report every few seconds until `until` ----
exports.startTracking = asyncHandler(async (req, res) => {
  const b = v.object(req.body || {}, { durationSeconds: v.optional(v.number({ min: tracking.MIN_SECONDS, max: tracking.MAX_SECONDS, int: true }), tracking.DEFAULT_SECONDS) });
  const device = await loadOwnedDevice(req.user, req.params.id);
  const now = Date.now();
  device.tracking = { startedAt: new Date(now), until: new Date(now + b.durationSeconds * 1000) };
  await device.save();
  hub.notify(device._id); // wake the phone's waiting poll so it starts immediately
  await activity.record(req.user._id, 'tracking.start', { deviceId: device._id, message: `Live tracking for ${b.durationSeconds}s` });
  sockets.emitToUser(req.user._id, 'device:status', { deviceId: String(device._id), tracking: tracking.trackingState(device.tracking) });
  const dto = deviceDto(device);
  res.json({
    tracking: dto.tracking,
    deviceOnline: dto.online,
    note: dto.online
      ? 'Tracking requested. It is only "receiving live" once the phone sends a fresh position.'
      : 'This phone has not contacted the server recently. Tracking starts when it reconnects, if that happens before the session ends.',
  });
});

exports.stopTracking = asyncHandler(async (req, res) => {
  const device = await loadOwnedDevice(req.user, req.params.id);
  device.tracking = { startedAt: null, until: null };
  await device.save();
  hub.notify(device._id);
  await activity.record(req.user._id, 'tracking.stop', { deviceId: device._id });
  sockets.emitToUser(req.user._id, 'device:status', { deviceId: String(device._id), tracking: tracking.trackingState(device.tracking) });
  res.json({ tracking: deviceDto(device).tracking });
});
