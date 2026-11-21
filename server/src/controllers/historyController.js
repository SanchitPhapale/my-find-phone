'use strict';
const ActivityLog = require('../models/ActivityLog');
const asyncHandler = require('../utils/asyncHandler');
const { badRequest } = require('../utils/errors');
const { loadOwnedDevice } = require('../services/deviceAccess');

async function query(req, deviceId) {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);
  const filter = { user: req.user._id };
  if (deviceId) filter.device = (await loadOwnedDevice(req.user, deviceId))._id;
  if (req.query.before !== undefined) {
    const d = new Date(String(req.query.before));
    if (Number.isNaN(d.getTime())) throw badRequest('before must be an ISO date');
    filter.at = { $lt: d };
  }
  const rows = await ActivityLog.find(filter).sort({ at: -1 }).limit(limit);
  return { events: rows.map((r) => ({ id: String(r._id), type: r.type, message: r.message, deviceId: r.device ? String(r.device) : null, at: r.at })), nextBefore: rows.length === limit ? rows[rows.length - 1].at : null };
}

exports.all = asyncHandler(async (req, res) => res.json(await query(req, req.query.deviceId ? String(req.query.deviceId) : null)));
exports.forDevice = asyncHandler(async (req, res) => res.json(await query(req, req.params.id)));
