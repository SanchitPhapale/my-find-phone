'use strict';
const PushSubscription = require('../models/PushSubscription');
const config = require('../config');
const asyncHandler = require('../utils/asyncHandler');
const v = require('../utils/validate');
const { badRequest } = require('../utils/errors');
const push = require('../services/pushService');
const policy = require('../utils/pushPolicy');
const { loadOwnedDevice } = require('../services/deviceAccess');

// Public: lets the browser subscribe. The public VAPID key is not a secret.
exports.publicKey = asyncHandler(async (_req, res) => {
  res.json({ enabled: push.isEnabled(), publicKey: push.isEnabled() ? config.vapidPublicKey : null });
});

exports.status = asyncHandler(async (req, res) => {
  res.json({ enabled: push.isEnabled(), subscriptions: await PushSubscription.countDocuments({ user: req.user._id }) });
});

exports.subscribe = asyncHandler(async (req, res) => {
  if (!push.isEnabled()) throw badRequest('Notifications are not configured on this server (VAPID keys missing)');
  const sub = v.object(req.body, {
    endpoint: v.string({ min: 20, max: 600, pattern: /^https:\/\// }),
    keys: (val) => v.object(val, { p256dh: v.string({ min: 20, max: 200 }), auth: v.string({ min: 8, max: 100 }) }),
    deviceId: v.optional(v.objectId()),
  });
  const device = sub.deviceId ? await loadOwnedDevice(req.user, sub.deviceId) : null; // only your own phone can be linked
  await PushSubscription.findOneAndUpdate(
    { endpoint: sub.endpoint },
    { $set: { user: req.user._id, device: device ? device._id : null, p256dh: sub.keys.p256dh, auth: sub.keys.auth, client: (req.get('user-agent') || '').slice(0, 120) } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  res.status(201).json({ subscribed: true });
});

exports.unsubscribe = asyncHandler(async (req, res) => {
  const b = v.object(req.body, { endpoint: v.string({ min: 20, max: 600 }) });
  await PushSubscription.deleteOne({ endpoint: b.endpoint, user: req.user._id });
  res.status(204).end();
});

// Sends a real test notification. "sent" = accepted by the browser vendor's push service.
exports.test = asyncHandler(async (req, res) => {
  if (!push.isEnabled()) throw badRequest('Notifications are not configured on this server (VAPID keys missing)');
  const r = await push.sendToUser(req.user._id, policy.buildTestPush());
  res.json({ ...r, note: r.sent ? 'Accepted by the push service. If nothing appears, check the phone/browser notification settings.' : 'No subscribed device accepted the message.' });
});
