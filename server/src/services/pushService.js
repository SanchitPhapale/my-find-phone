'use strict';
/**
 * Web Push (notifications for the website/PWA). Needs VAPID keys (npm run vapid). Without them push is simply
 * disabled and the website says so. A "sent" count only means the push service ACCEPTED the message; the server
 * cannot know whether the phone actually showed it.
 */
const config = require('../config');
const logger = require('../utils/logger');
const policy = require('../utils/pushPolicy');
const PushSubscription = require('../models/PushSubscription');
const User = require('../models/User');
const Device = require('../models/Device');

let sender = null;

function init() {
  if (!config.pushEnabled) return false;
  try {
    const webpush = require('web-push');
    webpush.setVapidDetails(config.vapidSubject, config.vapidPublicKey, config.vapidPrivateKey);
    sender = (sub, payload, opts) => webpush.sendNotification(sub, payload, opts);
    logger.info('push.enabled');
    return true;
  } catch (e) {
    logger.warn('push.disabled', { message: e.message });
    return false;
  }
}

const isEnabled = () => sender !== null;

async function sendToUser(userId, payload) {
  if (!sender) return { sent: 0, failed: 0, enabled: false };
  const subs = await PushSubscription.find({ user: userId });
  let sent = 0;
  let failed = 0;
  for (const s of subs) {
    try {
      await sender({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600, urgency: 'high' });
      sent += 1;
    } catch (err) {
      failed += 1;
      if (policy.isStaleSubscriptionError(err)) await PushSubscription.deleteOne({ _id: s._id }); // browser unsubscribed
      else logger.warn('push.send_failed', { status: err.statusCode, message: err.message });
    }
  }
  return { sent, failed, enabled: true };
}

/** Notifications addressed to ONE registered browser-phone (subscriptions saved from that phone's "This phone" page). */
async function sendToDevice(deviceId, payload) {
  if (!sender) return { sent: 0, failed: 0, enabled: false };
  const subs = await PushSubscription.find({ device: deviceId });
  let sent = 0; let failed = 0;
  for (const s of subs) {
    try { await sender({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 600, urgency: 'high' }); sent += 1; }
    catch (err) { failed += 1; if (policy.isStaleSubscriptionError(err)) await PushSubscription.deleteOne({ _id: s._id }); else logger.warn('push.device_send_failed', { status: err.statusCode }); }
  }
  return { sent, failed, enabled: true };
}

/** Called when a ring/vibrate is queued for a browser-phone. Never throws. */
async function notifyDeviceCommand(device, cmd) {
  try {
    if (!sender || device.platform !== 'pwa' || cmd.type === 'stop_ring') return;
    await sendToDevice(device._id, policy.buildDeviceAlert(cmd.type));
  } catch (e) { logger.warn('push.device_alert_failed', { message: e.message }); }
}

async function userWants(userId, kind) {
  const u = await User.findById(userId).select('settings');
  return Boolean(u) && policy.wants(u.settings && u.settings.push, kind);
}

/** Called when a command reaches a final state. Never throws. */
async function notifyCommandOutcome(cmd) {
  try {
    if (!sender || !(await userWants(cmd.user, policy.KINDS.commands))) return;
    const device = await Device.findById(cmd.device).select('name');
    const payload = policy.buildCommandPush({ deviceName: device ? device.name : 'Your phone', type: cmd.type, status: cmd.status, failureReason: cmd.failureReason });
    if (payload) await sendToUser(cmd.user, payload);
  } catch (e) { logger.warn('push.command_failed', { message: e.message }); }
}

/** Timer job: tell owners (who opted in) that a phone stopped contacting the server. Each outage is notified once. */
async function checkOffline() {
  if (!sender) return 0;
  const now = Date.now();
  const rows = await Device.find({
    revokedAt: null,
    offlineNotifiedAt: null,
    lastSeenAt: { $lt: new Date(now - config.offlineNotifyAfterSeconds * 1000), $gt: new Date(now - 7 * 24 * 3600 * 1000) },
  }).limit(50);
  for (const d of rows) {
    d.offlineNotifiedAt = new Date();
    await d.save();
    try { if (await userWants(d.user, policy.KINDS.offline)) await sendToUser(d.user, policy.buildOfflinePush(d.name)); }
    catch (e) { logger.warn('push.offline_failed', { message: e.message }); }
  }
  return rows.length;
}

module.exports = { init, isEnabled, sendToUser, sendToDevice, notifyDeviceCommand, notifyCommandOutcome, checkOffline };
