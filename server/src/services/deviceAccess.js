'use strict';
const mongoose = require('mongoose');
const Device = require('../models/Device');
const { notFound } = require('../utils/errors');

/**
 * AUTHORIZATION: loads a device only if it belongs to the signed-in user and is not revoked.
 * A device that belongs to someone else returns the SAME 404 as a device that does not exist,
 * so ids cannot be probed.
 */
async function loadOwnedDevice(user, id, { select } = {}) {
  if (!mongoose.isValidObjectId(id) || String(id).length !== 24) throw notFound('Device not found');
  const q = Device.findOne({ _id: id, user: user._id, revokedAt: null });
  if (select) q.select(select);
  const device = await q;
  if (!device) throw notFound('Device not found');
  return device;
}

module.exports = { loadOwnedDevice };
