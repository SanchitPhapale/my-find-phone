'use strict';
const mongoose = require('mongoose');

const activitySchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  device: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', default: null },
  type: { type: String, required: true, maxlength: 60 },
  message: { type: String, maxlength: 200, default: '' },
  at: { type: Date, default: Date.now },
});

activitySchema.index({ user: 1, at: -1 });
activitySchema.index({ device: 1, at: -1 });
activitySchema.index({ at: 1 }, { expireAfterSeconds: 180 * 24 * 3600 });

module.exports = mongoose.model('ActivityLog', activitySchema);
