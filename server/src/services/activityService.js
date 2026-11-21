'use strict';
const ActivityLog = require('../models/ActivityLog');
const logger = require('../utils/logger');

/** Audit trail. Never throws: a logging failure must not break the user's request. */
async function record(userId, type, { deviceId = null, message = '' } = {}) {
  try {
    await ActivityLog.create({ user: userId, device: deviceId, type, message: String(message).slice(0, 200) });
  } catch (e) {
    logger.warn('activity.record_failed', { type, message: e.message });
  }
}

module.exports = { record };
