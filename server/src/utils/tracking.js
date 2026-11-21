'use strict';
/** Live-tracking session rules (pure logic). The phone is told to report its position every few seconds until `until`. */
const MIN_SECONDS = 30;
const MAX_SECONDS = 1800;
const DEFAULT_SECONDS = 300;
const INTERVAL_SECONDS = 10;

function trackingState(tracking, now = Date.now()) {
  const until = tracking && tracking.until ? new Date(tracking.until).getTime() : 0;
  const active = until > now;
  return {
    active,
    until: active ? new Date(until).toISOString() : null,
    startedAt: active && tracking.startedAt ? new Date(tracking.startedAt).toISOString() : null,
    intervalSeconds: INTERVAL_SECONDS,
  };
}

/** Is the phone really sending live fixes? True only if tracking is active AND the newest fix is recent. */
function isReceivingLive(tracking, lastFixAt, now = Date.now()) {
  if (!trackingState(tracking, now).active || !lastFixAt) return false;
  return now - new Date(lastFixAt).getTime() <= INTERVAL_SECONDS * 3 * 1000;
}

module.exports = { MIN_SECONDS, MAX_SECONDS, DEFAULT_SECONDS, INTERVAL_SECONDS, trackingState, isReceivingLive };
