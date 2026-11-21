'use strict';
const mongoose = require('mongoose');

// Latest Bluetooth sighting of a phone as measured by one of the owner's Android finder phones (one row per phone).
const sightingSchema = new mongoose.Schema({
  device: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', required: true, unique: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  rssi: { type: Number, required: true, min: -100, max: -20 },
  state: { type: String, required: true },
  finderName: { type: String, maxlength: 60, default: '' },
  receivedAt: { type: Date, default: Date.now }, // server clock
});
sightingSchema.index({ receivedAt: 1 }, { expireAfterSeconds: 300 }); // stale sightings vanish by themselves

module.exports = mongoose.model('BleSighting', sightingSchema);
