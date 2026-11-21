'use strict';
const Location = require('../models/Location');
const asyncHandler = require('../utils/asyncHandler');
const { loadOwnedDevice } = require('../services/deviceAccess');
const { deviceDto, isOnline } = require('../services/dto');

const LIVE_MAX_AGE_MS = 2 * 60 * 1000;

// "LIVE" is claimed only when the phone is online AND its newest fix is under 2 minutes old; otherwise "LAST KNOWN".
exports.latest = asyncHandler(async (req, res) => {
  const device = await loadOwnedDevice(req.user, req.params.deviceId);
  const dto = deviceDto(device);
  const loc = dto.lastLocation;
  const live = Boolean(loc) && isOnline(device) && Date.now() - new Date(loc.recordedAt).getTime() < LIVE_MAX_AGE_MS;
  res.json({
    deviceId: dto.id,
    location: loc,
    kind: loc ? (live ? 'LIVE' : 'LAST_KNOWN') : 'NONE',
    deviceOnline: dto.online,
    locationPermission: dto.locationPermission,
    tracking: dto.tracking,
  });
});

exports.history = asyncHandler(async (req, res) => {
  const device = await loadOwnedDevice(req.user, req.params.deviceId);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
  const rows = await Location.find({ device: device._id, user: req.user._id }).sort({ recordedAt: -1 }).limit(limit);
  res.json({ points: rows.map((r) => ({ lat: r.lat, lng: r.lng, accuracyM: r.accuracyM, source: r.source, recordedAt: r.recordedAt })) });
});
