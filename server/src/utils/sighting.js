'use strict';
/**
 * BLE "sightings": the Android FINDER phone measures the lost phone's Bluetooth signal and (when it has internet)
 * relays it, so the website radar can show it live. A browser can NOT scan Bluetooth itself.
 * Freshness is judged by the SERVER clock (receivedAt), never by the phone's clock.
 */
const STATES = ['VERY_FAR', 'FAR', 'SEARCHING', 'GETTING_CLOSER', 'CLOSE', 'VERY_CLOSE', 'FOUND']; // NO_SIGNAL is never relayed
const FRESH_SECONDS = 15;

const isFresh = (receivedAt, now = Date.now()) => Boolean(receivedAt) && now - new Date(receivedAt).getTime() <= FRESH_SECONDS * 1000;

function sightingDto(s, now = Date.now()) {
  if (!s || !isFresh(s.receivedAt, now)) return null; // stale detection is no detection
  return { rssi: s.rssi, state: s.state, finderName: s.finderName || '', receivedAt: new Date(s.receivedAt).toISOString(), ageSeconds: Math.max(0, Math.round((now - new Date(s.receivedAt).getTime()) / 1000)) };
}

module.exports = { STATES, FRESH_SECONDS, isFresh, sightingDto };
