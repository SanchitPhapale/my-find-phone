// Geometry and the radar MODEL. Pure functions: nothing here invents data. If a value cannot be known reliably it is
// returned as null / reliable:false together with the reason, and the screen shows that reason instead of a number.
const R = 6371008.8; // mean Earth radius in metres
const rad = (d) => (d * Math.PI) / 180;

export function haversineM(a, b) {
  const dLat = rad(b.lat - a.lat); const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial compass bearing from a to b, degrees 0..360 (0 = north, 90 = east). */
export function bearingDeg(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export const compass = (deg) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];

export function formatDistance(m) {
  if (m == null) return '-';
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(m < 10000 ? 2 : 1)} km`;
}

/** East/north offset in metres of p from c (accurate enough for the few km a radar shows). */
export function offsetsM(c, p) {
  return { east: rad(p.lng - c.lng) * R * Math.cos(rad(c.lat)), north: rad(p.lat - c.lat) * R };
}

const RANGES = [25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 100000, 500000, 2000000];
/** Smallest radar range (metres at the outer ring) that keeps `needM` inside about 80% of the radius. */
export function chooseRangeM(needM) {
  const want = Math.max(needM || 0, 1) / 0.8;
  return RANGES.find((r) => r >= want) || RANGES[RANGES.length - 1];
}

const VIEWER_MAX_AGE_MS = 60 * 1000;
const TARGET_FRESH_MS = 2 * 60 * 1000;

/**
 * Can we honestly tell the user "distance and direction to the phone"?
 *   viewer = { lat, lng, accuracyM, at(ms) } from THIS browser's geolocation, target = { lat, lng, accuracyM, recordedAt }
 * reliable direction needs: both fixes known + recent + accuracy values, and a distance clearly larger than the combined error.
 */
export function assessDirection(viewer, target, now = Date.now()) {
  if (!target) return { available: false, reliable: false, reason: 'The phone has not reported a location yet.' };
  if (!viewer) return { available: false, reliable: false, reason: 'Allow location on THIS device to get distance and direction.' };
  if (now - viewer.at > VIEWER_MAX_AGE_MS) return { available: false, reliable: false, reason: 'Your own location is older than 60 s; waiting for a new one.' };
  const distanceM = haversineM(viewer, target);
  const targetAgeMs = now - new Date(target.recordedAt).getTime();
  const base = { available: true, distanceM, bearingDeg: bearingDeg(viewer, target), toLastKnown: targetAgeMs > TARGET_FRESH_MS, targetAgeMs };
  if (viewer.accuracyM == null || target.accuracyM == null) return { ...base, reliable: false, errorM: null, reason: 'GPS accuracy is not known for both devices, so the direction cannot be trusted.' };
  const errorM = Math.sqrt(viewer.accuracyM ** 2 + target.accuracyM ** 2);
  if (distanceM < 3 * errorM) return { ...base, reliable: false, errorM, reason: `Closer than the GPS error (about ±${Math.round(errorM)} m). Distance and direction cannot be trusted - look around or use Ring / Bluetooth.` };
  return { ...base, reliable: true, errorM, reason: '' };
}

/**
 * Everything the radar draws, computed from REAL inputs only.
 *   target: last location { lat, lng, accuracyM, recordedAt } or null     trail: recent real fixes of the target (oldest first)
 *   viewer: this device's fix or null    ble: fresh Bluetooth sighting relayed by an Android finder phone or null
 * Coordinates in the result are unit-disc positions: x to the east, y to the north, both in [-1, 1].
 */
export function buildRadarModel({ target, trail = [], viewer = null, ble = null, now = Date.now() }) {
  if (!target) return { empty: true, reason: 'No position has been reported by this phone yet, so there is nothing to plot.' };
  const dir = assessDirection(viewer, target, now);
  const viewerCentred = dir.available;
  const centre = viewerCentred ? viewer : target;

  const targetOff = offsetsM(centre, target);
  const trailOffs = trail.filter((p) => p.recordedAt !== target.recordedAt).map((p) => ({ ...offsetsM(centre, p), recordedAt: p.recordedAt }));
  const farthest = Math.max(Math.hypot(targetOff.east, targetOff.north), ...trailOffs.map((o) => Math.hypot(o.east, o.north)).slice(-40), 0);
  const rangeM = chooseRangeM(viewerCentred ? Math.hypot(targetOff.east, targetOff.north) : farthest);
  const toUnit = (o) => ({ x: o.east / rangeM, y: o.north / rangeM });

  const dots = [];
  let outside = 0;
  for (const o of trailOffs) {
    const u = toUnit(o);
    if (Math.hypot(u.x, u.y) > 1) { outside += 1; continue; }
    dots.push({ ...u, ageS: Math.max(0, Math.round((now - new Date(o.recordedAt).getTime()) / 1000)) });
  }
  const tu = toUnit(targetOff);
  return {
    empty: false,
    mode: viewerCentred ? 'viewer-centred' : 'target-centred',
    rangeM,
    rings: [0.25, 0.5, 0.75, 1].map((f) => ({ r: f, metres: rangeM * f })),
    target: { x: tu.x, y: tu.y, accuracyR: target.accuracyM != null ? Math.min(1, target.accuracyM / rangeM) : null, ageS: Math.max(0, Math.round((now - new Date(target.recordedAt).getTime()) / 1000)), fresh: now - new Date(target.recordedAt).getTime() <= TARGET_FRESH_MS },
    you: viewerCentred ? { x: 0, y: 0, accuracyR: viewer.accuracyM != null ? Math.min(1, viewer.accuracyM / rangeM) : null } : null,
    dots,
    outsideCount: outside,
    direction: dir,
    ble: ble ? { state: ble.state, rssi: ble.rssi, ageSeconds: ble.ageSeconds } : null,
  };
}
