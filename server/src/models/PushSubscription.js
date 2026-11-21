'use strict';
const mongoose = require('mongoose');

// One row per browser/PWA installation that agreed to receive notifications.
const pushSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    endpoint: { type: String, required: true, unique: true, maxlength: 600 },
    p256dh: { type: String, required: true, maxlength: 200 },
    auth: { type: String, required: true, maxlength: 100 },
    device: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', default: null, index: true }, // set when the subscription belongs to a registered browser-phone
    client: { type: String, maxlength: 120, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('PushSubscription', pushSchema);
