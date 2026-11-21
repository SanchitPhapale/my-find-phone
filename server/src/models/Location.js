'use strict';
const mongoose = require('mongoose');

const locationSchema = new mongoose.Schema({
  device: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  lat: { type: Number, required: true, min: -90, max: 90 },
  lng: { type: Number, required: true, min: -180, max: 180 },
  accuracyM: { type: Number, min: 0, default: null },
  source: { type: String, enum: ['gps', 'network', 'fused', 'browser', 'unknown'], default: 'unknown' },
  recordedAt: { type: Date, required: true }, // when the phone measured it
  receivedAt: { type: Date, default: Date.now }, // when the server stored it
});

locationSchema.index({ device: 1, recordedAt: -1 });
locationSchema.index({ receivedAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 }); // privacy: keep 90 days

module.exports = mongoose.model('Location', locationSchema);
