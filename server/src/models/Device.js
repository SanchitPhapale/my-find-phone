'use strict';
const mongoose = require('mongoose');

const deviceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    installId: { type: String, maxlength: 64 }, // random id created by the app on first launch (lets a reinstall re-pair)
    name: { type: String, required: true, trim: true, maxlength: 60 },
    platform: { type: String, enum: ['android', 'pwa'], default: 'android' }, // pwa = the installed website running on a phone/browser
    model: { type: String, maxlength: 80, default: '' },
    osVersion: { type: String, maxlength: 40, default: '' },
    appVersion: { type: String, maxlength: 40, default: '' },
    secretHash: { type: String, required: true, select: false }, // sha256 of the device secret (secret itself is never stored)
    bleKey: { type: String, required: true, select: false }, // base64, 32 bytes, shared with the owner's finder phone
    ble: {
      supported: { type: Boolean, default: false },
      advertiseSupported: { type: Boolean, default: false },
      advertising: { type: Boolean, default: false }, // as last reported by the device
    },
    locationPermission: { type: String, enum: ['granted', 'approximate', 'denied', 'unknown'], default: 'unknown' },
    battery: {
      level: { type: Number, min: 0, max: 100, default: null },
      charging: { type: Boolean, default: null },
      at: { type: Date, default: null },
    },
    lastSeenAt: { type: Date, default: null },
    lastLocation: {
      lat: Number,
      lng: Number,
      accuracyM: Number,
      recordedAt: Date,
      source: String,
    },
    backgroundLocation: { type: Boolean, default: null }, // can the app read location while closed? (as reported by the phone)
    tracking: {
      startedAt: { type: Date, default: null },
      until: { type: Date, default: null }, // live tracking is ON while until > now
    },
    offlineNotifiedAt: { type: Date, default: null },
    lost: { type: Boolean, default: false },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

deviceSchema.index({ user: 1, revokedAt: 1, createdAt: -1 });
deviceSchema.index({ user: 1, installId: 1 }, { unique: true, partialFilterExpression: { installId: { $type: 'string' } } });

module.exports = mongoose.model('Device', deviceSchema);
