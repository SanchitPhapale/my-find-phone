'use strict';
const mongoose = require('mongoose');

const lostModeSchema = new mongoose.Schema(
  {
    device: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    active: { type: Boolean, default: false },
    message: { type: String, maxlength: 200, default: '' }, // shown on the lost phone
    contactPhone: { type: String, maxlength: 20, default: '' }, // shown on the lost phone
    activatedAt: Date,
    deactivatedAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model('LostMode', lostModeSchema);
