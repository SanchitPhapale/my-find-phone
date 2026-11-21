'use strict';
/**
 * Reference implementation of the BLE identity token. The Android app implements the same algorithm in
 * BleIdentity.kt; both are checked against the same test vector (see tests/unit and the Android unit test).
 *
 *   token       = first 8 bytes of HMAC-SHA256(bleKey, "MFP1" || uint64_be(windowIndex))
 *   windowIndex = floor(unixSeconds / 300)
 *
 * The advertising phone broadcasts the token; the finder phone (same account, holds bleKey) accepts tokens
 * for windows [now-1, now, now+1]. It IDENTIFIES a device; it is not a secure channel (see docs/ble.md).
 */
const crypto = require('crypto');

const WINDOW_SECONDS = 300;
const PREFIX = Buffer.from('MFP1', 'ascii');

const windowIndex = (nowMs, windowSeconds = WINDOW_SECONDS) => Math.floor(nowMs / 1000 / windowSeconds);

function tokenFor(key, index) {
  const msg = Buffer.alloc(PREFIX.length + 8);
  PREFIX.copy(msg, 0);
  msg.writeBigUInt64BE(BigInt(index), PREFIX.length);
  return crypto.createHmac('sha256', key).update(msg).digest().subarray(0, 8);
}

function matches(key, tokenBytes, nowMs, windowSeconds = WINDOW_SECONDS) {
  const given = Buffer.from(tokenBytes);
  if (given.length !== 8) return false;
  const w = windowIndex(nowMs, windowSeconds);
  return [w - 1, w, w + 1].some((i) => crypto.timingSafeEqual(tokenFor(key, i), given));
}

module.exports = { WINDOW_SECONDS, windowIndex, tokenFor, matches };
