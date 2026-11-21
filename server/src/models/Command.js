'use strict';
const mongoose = require('mongoose');
const { STATES, TYPES } = require('../utils/commandLifecycle');

const commandSchema = new mongoose.Schema(
  {
    commandId: { type: String, required: true, unique: true }, // random UUID, the public identifier
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    device: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', required: true },
    type: { type: String, enum: TYPES, required: true },
    params: { durationSeconds: { type: Number, min: 1, max: 120 } },
    status: { type: String, enum: STATES, required: true, default: 'accepted' },
    statusHistory: [{ _id: false, status: String, at: Date }],
    idempotencyKey: { type: String, maxlength: 80 }, // replay/duplicate protection for client retries
    expiresAt: { type: Date, required: true },
    deliveredAt: Date,
    acknowledgedAt: Date,
    executedAt: Date,
    failedAt: Date,
    failureReason: { type: String, maxlength: 200 },
  },
  { timestamps: true }
);

commandSchema.index({ device: 1, status: 1, expiresAt: 1 });
commandSchema.index({ user: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });
commandSchema.index({ status: 1, expiresAt: 1 });
commandSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });

module.exports = mongoose.model('Command', commandSchema);
