'use strict';
const crypto = require('crypto');
const Command = require('../models/Command');
const config = require('../config');
const hub = require('./deviceHub');
const sockets = require('../sockets');
const activity = require('./activityService');
const push = require('./pushService');
const { commandDto, isOnline } = require('./dto');
const { allowedFrom, isTerminal } = require('../utils/commandLifecycle');
const { ApiError } = require('../utils/errors');

const MAX_ACTIVE_PER_DEVICE = 5;

function emitUpdate(cmd) {
  sockets.emitToUser(cmd.user, 'command:update', commandDto(cmd));
}

/**
 * Create a command for a device the caller OWNS (the controller verified ownership before calling this).
 * Honest status: it is stored as "queued". It is never "delivered" until the phone fetches it.
 */
async function create({ user, device, type, params = {}, idempotencyKey }) {
  if (idempotencyKey) {
    const existing = await Command.findOne({ user: user._id, idempotencyKey });
    if (existing) return { command: existing, deduplicated: true, deviceOnline: isOnline(device) };
  }
  const active = await Command.countDocuments({ device: device._id, status: { $in: ['accepted', 'queued', 'delivered', 'acknowledged'] }, expiresAt: { $gt: new Date() } });
  if (active >= MAX_ACTIVE_PER_DEVICE) throw new ApiError(429, 'TOO_MANY_PENDING', 'This phone already has several commands waiting. Wait for them to finish or expire.');

  const now = new Date();
  const command = await Command.create({
    commandId: crypto.randomUUID(),
    user: user._id,
    device: device._id,
    type,
    params,
    status: 'queued',
    statusHistory: [{ status: 'accepted', at: now }, { status: 'queued', at: now }],
    idempotencyKey,
    expiresAt: new Date(now.getTime() + config.commandTtlSeconds * 1000),
  });
  hub.notify(device._id);
  emitUpdate(command);
  push.notifyDeviceCommand(device, command); // browser-phones only; fire-and-forget
  await activity.record(user._id, `command.${type}`, { deviceId: device._id, message: `Command ${type} queued` });
  return { command, deduplicated: false, deviceOnline: isOnline(device) };
}

/** Hand pending commands to a polling phone. queued -> delivered happens atomically (exactly once);
 *  delivered-but-unacknowledged commands are re-sent (the phone de-duplicates by commandId and acks). */
async function claimDeliverable(deviceId) {
  const now = new Date();
  const candidates = await Command.find({ device: deviceId, status: { $in: ['queued', 'delivered'] }, expiresAt: { $gt: now } }).sort({ createdAt: 1 }).limit(10);
  const out = [];
  for (const c of candidates) {
    if (c.status === 'queued') {
      const updated = await Command.findOneAndUpdate(
        { _id: c._id, status: 'queued' },
        { $set: { status: 'delivered', deliveredAt: now }, $push: { statusHistory: { status: 'delivered', at: now } } },
        { new: true }
      );
      if (updated) { emitUpdate(updated); out.push(updated); }
    } else out.push(c);
  }
  return out.map((c) => ({ commandId: c.commandId, type: c.type, params: c.params || {}, createdAt: c.createdAt, expiresAt: c.expiresAt }));
}

/** Device-reported transition (acknowledged / executed / failed). Idempotent for repeats, strict for illegal moves. */
async function deviceTransition(deviceId, commandId, to, failureReason) {
  const now = new Date();
  const set = { status: to, [`${{ acknowledged: 'acknowledged', executed: 'executed', failed: 'failed' }[to]}At`]: now };
  if (to === 'failed') set.failureReason = String(failureReason || 'unspecified').slice(0, 200);
  const updated = await Command.findOneAndUpdate(
    { commandId, device: deviceId, status: { $in: allowedFrom(to) }, expiresAt: { $gt: now } },
    { $set: set, $push: { statusHistory: { status: to, at: now } } },
    { new: true }
  );
  if (updated) {
    emitUpdate(updated);
    await activity.record(updated.user, `command.${updated.type}.${to}`, { deviceId, message: to === 'failed' ? set.failureReason : '' });
    if (to === 'executed' || to === 'failed') push.notifyCommandOutcome(updated); // fire-and-forget, never throws
    return updated;
  }
  const current = await Command.findOne({ commandId, device: deviceId });
  if (!current) throw new ApiError(404, 'NOT_FOUND', 'Unknown command');
  if (current.status === to) return current; // repeat of the same report: fine
  if (current.status === 'expired' || (current.expiresAt <= now && !isTerminal(current.status))) throw new ApiError(409, 'COMMAND_EXPIRED', 'Command expired');
  throw new ApiError(409, 'ILLEGAL_TRANSITION', `Cannot move a ${current.status} command to ${to}`);
}

/** Mark overdue commands as expired. Runs on a timer (server.js). */
async function expireStale() {
  const now = new Date();
  const stale = await Command.find({ status: { $in: ['accepted', 'queued', 'delivered', 'acknowledged'] }, expiresAt: { $lte: now } }).limit(200);
  for (const c of stale) {
    const updated = await Command.findOneAndUpdate(
      { _id: c._id, status: { $in: ['accepted', 'queued', 'delivered', 'acknowledged'] } },
      { $set: { status: 'expired' }, $push: { statusHistory: { status: 'expired', at: now } } },
      { new: true }
    );
    if (updated) { emitUpdate(updated); push.notifyCommandOutcome(updated); }
  }
  return stale.length;
}

module.exports = { create, claimDeliverable, deviceTransition, expireStale, MAX_ACTIVE_PER_DEVICE };
