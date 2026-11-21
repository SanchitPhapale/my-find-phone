'use strict';
// Shapes returned to clients. Secrets (secretHash, bleKey, passwordHash) never pass through here.
const config = require('../config');
const { describe } = require('../utils/commandLifecycle');
const { trackingState, isReceivingLive } = require('../utils/tracking');

const isOnline = (device) => Boolean(device.lastSeenAt) && Date.now() - new Date(device.lastSeenAt).getTime() < config.deviceOnlineWindowSeconds * 1000;

function deviceDto(d) {
  const loc = d.lastLocation && d.lastLocation.lat != null ? {
    lat: d.lastLocation.lat, lng: d.lastLocation.lng, accuracyM: d.lastLocation.accuracyM ?? null,
    recordedAt: d.lastLocation.recordedAt, source: d.lastLocation.source || 'unknown',
  } : null;
  return {
    id: String(d._id),
    name: d.name,
    platform: d.platform,
    model: d.model,
    osVersion: d.osVersion,
    appVersion: d.appVersion,
    registeredAt: d.createdAt,
    lastSeenAt: d.lastSeenAt,
    online: isOnline(d),
    battery: d.battery && d.battery.level != null ? { level: d.battery.level, charging: d.battery.charging, at: d.battery.at } : null,
    ble: { supported: !!(d.ble && d.ble.supported), advertiseSupported: !!(d.ble && d.ble.advertiseSupported), advertising: !!(d.ble && d.ble.advertising) },
    locationPermission: d.locationPermission,
    backgroundLocation: d.backgroundLocation === undefined ? null : d.backgroundLocation,
    lastLocation: loc,
    tracking: { ...trackingState(d.tracking), receivingLive: isReceivingLive(d.tracking, loc && loc.recordedAt) },
    lost: !!d.lost,
  };
}

const commandDto = (c) => ({
  id: c.commandId,
  deviceId: String(c.device),
  type: c.type,
  params: c.params || {},
  status: c.status,
  meaning: describe(c.status),
  createdAt: c.createdAt,
  expiresAt: c.expiresAt,
  history: c.statusHistory || [],
  failureReason: c.failureReason || null,
});

const lostModeDto = (l) => (l ? { active: !!l.active, message: l.message || '', contactPhone: l.contactPhone || '', activatedAt: l.activatedAt || null } : { active: false, message: '', contactPhone: '', activatedAt: null });

module.exports = { deviceDto, commandDto, lostModeDto, isOnline };
