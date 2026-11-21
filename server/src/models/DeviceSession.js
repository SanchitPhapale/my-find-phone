'use strict';
const mongoose = require('mongoose');

// One row per signed-in client (browser or Android app). The refresh token itself is never stored, only its hash.
const sessionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    client: { type: String, maxlength: 120, default: '' }, // shortened User-Agent
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    replacedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    lastUsedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // MongoDB removes expired sessions automatically

module.exports = mongoose.model('DeviceSession', sessionSchema);
