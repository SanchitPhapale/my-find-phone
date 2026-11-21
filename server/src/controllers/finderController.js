'use strict';
// Gives the owner's FINDER phone what it needs to recognise the owner's lost phone over Bluetooth.
const Device = require('../models/Device');
const asyncHandler = require('../utils/asyncHandler');
const BleSighting = require('../models/BleSighting');
const v = require('../utils/validate');
const sockets = require('../sockets');
const { STATES, sightingDto } = require('../utils/sighting');
const { loadOwnedDevice } = require('../services/deviceAccess');

const BLE = { companyId: 0xffff, version: 1, windowSeconds: 300 };
const profile = (d) => ({ deviceId: String(d._id), name: d.name, advertiseSupported: d.ble.advertiseSupported, bleKey: d.bleKey, ...BLE });

exports.profiles = asyncHandler(async (req, res) => {
  const rows = await Device.find({ user: req.user._id, revokedAt: null, 'ble.advertiseSupported': true }).select('+bleKey');
  res.set('Cache-Control', 'no-store');
  res.json({ profiles: rows.map(profile) });
});

exports.profile = asyncHandler(async (req, res) => {
  const d = await loadOwnedDevice(req.user, req.params.deviceId, { select: '+bleKey' });
  res.set('Cache-Control', 'no-store');
  res.json({ profile: profile(d) });
});

// The Android FINDER phone relays what it measured over Bluetooth, so the website radar can show it live.
exports.postSighting = asyncHandler(async (req, res) => {
  const b = v.object(req.body, { rssi: v.number({ min: -100, max: -20 }), state: v.oneOf(STATES), finderName: v.optional(v.string({ max: 60 }), '') });
  const d = await loadOwnedDevice(req.user, req.params.deviceId);
  const row = await BleSighting.findOneAndUpdate(
    { device: d._id },
    { $set: { user: req.user._id, rssi: Math.round(b.rssi), state: b.state, finderName: b.finderName, receivedAt: new Date() } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  sockets.emitToUser(req.user._id, 'ble:update', { deviceId: String(d._id), ...sightingDto(row) });
  res.status(201).json({ stored: true });
});

exports.getSighting = asyncHandler(async (req, res) => {
  const d = await loadOwnedDevice(req.user, req.params.deviceId);
  res.set('Cache-Control', 'no-store');
  res.json({ deviceId: String(d._id), sighting: sightingDto(await BleSighting.findOne({ device: d._id })) }); // null = no fresh detection
});
