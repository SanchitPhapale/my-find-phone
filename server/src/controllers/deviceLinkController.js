'use strict';
// Endpoints used by the Android app itself (authenticated with the device credentials, not a user token).
const Device = require('../models/Device');
const Location = require('../models/Location');
const LostMode = require('../models/LostMode');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const v = require('../utils/validate');
const commands = require('../services/commandService');
const hub = require('../services/deviceHub');
const sockets = require('../sockets');
const logger = require('../utils/logger');
const { deviceDto, lostModeDto, isOnline } = require('../services/dto');
const { trackingState } = require('../utils/tracking');

async function touch(device, extra = {}) {
  const wasOnline = isOnline(device);
  const now = new Date();
  await Device.updateOne({ _id: device._id }, { $set: { lastSeenAt: now, offlineNotifiedAt: null, ...extra } });
  if (!wasOnline) sockets.emitToUser(device.user, 'device:status', { deviceId: String(device._id), online: true, lastSeenAt: now });
}

const lostState = async (device) => lostModeDto(await LostMode.findOne({ device: device._id, active: true }));
// Tracking is re-read from the database (the request may have waited up to 25 s since authentication).
const trackingFor = async (device) => {
  const d = await Device.findById(device._id).select('tracking');
  return trackingState(d && d.tracking);
};

exports.heartbeat = asyncHandler(async (req, res) => {
  const b = v.object(req.body, {
    batteryLevel: v.optional(v.number({ min: 0, max: 100 })),
    charging: v.optional(v.boolean()),
    bleSupported: v.optional(v.boolean()),
    bleAdvertiseSupported: v.optional(v.boolean()),
    bleAdvertising: v.optional(v.boolean()),
    locationPermission: v.optional(v.oneOf(['granted', 'approximate', 'denied', 'unknown'])),
    backgroundLocation: v.optional(v.boolean()),
    appVersion: v.optional(v.string({ max: 40 })),
    osVersion: v.optional(v.string({ max: 40 })),
  });
  const set = {};
  if (b.batteryLevel !== undefined) { set['battery.level'] = Math.round(b.batteryLevel); set['battery.charging'] = b.charging ?? null; set['battery.at'] = new Date(); }
  if (b.bleSupported !== undefined) set['ble.supported'] = b.bleSupported;
  if (b.bleAdvertiseSupported !== undefined) set['ble.advertiseSupported'] = b.bleAdvertiseSupported;
  if (b.bleAdvertising !== undefined) set['ble.advertising'] = b.bleAdvertising;
  if (b.locationPermission) set.locationPermission = b.locationPermission;
  if (b.backgroundLocation !== undefined) set.backgroundLocation = b.backgroundLocation;
  if (b.appVersion) set.appVersion = b.appVersion;
  if (b.osVersion) set.osVersion = b.osVersion;
  await touch(req.device, set);
  const fresh = await Device.findById(req.device._id);
  sockets.emitToUser(req.device.user, 'device:heartbeat', deviceDto(fresh));
  res.json({ ok: true, serverTime: new Date(), lostMode: await lostState(req.device), tracking: await trackingFor(req.device) });
});

// Long-poll: returns immediately if commands are waiting, otherwise holds the request up to `wait` seconds.
exports.poll = asyncHandler(async (req, res) => {
  const wait = Math.min(Math.max(parseInt(req.query.wait, 10) || 0, 0), 25);
  await touch(req.device);
  let list = await commands.claimDeliverable(req.device._id);
  if (!list.length && wait > 0) {
    const { promise, cancel } = hub.waitForWake(req.device._id, wait * 1000);
    res.on('close', cancel);
    await promise;
    if (res.destroyed) return; // the phone went away while waiting
    await touch(req.device);
    list = await commands.claimDeliverable(req.device._id);
  }
  if (list.length) logger.info('command.delivered', { count: list.length });
  res.json({ commands: list, lostMode: await lostState(req.device), tracking: await trackingFor(req.device), serverTime: new Date() });
});

exports.ack = asyncHandler(async (req, res) => {
  const c = await commands.deviceTransition(req.device._id, String(req.params.commandId), 'acknowledged');
  res.json({ commandId: c.commandId, status: c.status });
});

exports.result = asyncHandler(async (req, res) => {
  const b = v.object(req.body, { status: v.oneOf(['executed', 'failed']), reason: v.optional(v.string({ max: 200 })) });
  const c = await commands.deviceTransition(req.device._id, String(req.params.commandId), b.status, b.reason);
  res.json({ commandId: c.commandId, status: c.status });
});

exports.location = asyncHandler(async (req, res) => {
  const b = v.object(req.body, {
    lat: v.number({ min: -90, max: 90 }),
    lng: v.number({ min: -180, max: 180 }),
    accuracyM: v.optional(v.number({ min: 0, max: 100000 })),
    recordedAt: v.isoDate(),
    source: v.optional(v.oneOf(['gps', 'network', 'fused', 'browser', 'unknown']), 'unknown'),
  });
  const owner = await User.findById(req.device.user).select('settings');
  const keepHistory = !owner || owner.settings.locationHistory !== false;
  if (keepHistory) await Location.create({ device: req.device._id, user: req.device.user, lat: b.lat, lng: b.lng, accuracyM: b.accuracyM ?? null, source: b.source, recordedAt: b.recordedAt });

  // Only move "last location" forward in time (a delayed upload must not overwrite a newer fix).
  const r = await Device.updateOne(
    { _id: req.device._id, $or: [{ 'lastLocation.recordedAt': { $exists: false } }, { 'lastLocation.recordedAt': { $lt: b.recordedAt } }] },
    { $set: { lastLocation: { lat: b.lat, lng: b.lng, accuracyM: b.accuracyM ?? null, recordedAt: b.recordedAt, source: b.source }, lastSeenAt: new Date() } }
  );
  if (r.modifiedCount) sockets.emitToUser(req.device.user, 'location:update', { deviceId: String(req.device._id), lat: b.lat, lng: b.lng, recordedAt: b.recordedAt });
  res.status(201).json({ stored: keepHistory, updatedLastKnown: r.modifiedCount === 1 });
});
