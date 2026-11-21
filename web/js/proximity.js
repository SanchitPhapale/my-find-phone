/**
 * Proximity estimation from BLE RSSI samples.
 *
 * IMPORTANT: RSSI is an approximate signal-strength reading. It does NOT give exact distance or direction
 * (walls, bodies, antenna orientation and interference all change it). This module only turns a noisy signal
 * into a stable "approximate proximity" label. The Android app (ProximityEstimator.kt) implements the SAME rules.
 *
 * Pure logic with no DOM access, so it can be unit tested in Node.
 */
export const STATES = ['NO_SIGNAL', 'VERY_FAR', 'FAR', 'SEARCHING', 'GETTING_CLOSER', 'CLOSE', 'VERY_CLOSE', 'FOUND'];
export const LABELS = { NO_SIGNAL: 'NO SIGNAL', VERY_FAR: 'VERY FAR', FAR: 'FAR', SEARCHING: 'SEARCHING', GETTING_CLOSER: 'GETTING CLOSER', CLOSE: 'CLOSE', VERY_CLOSE: 'VERY CLOSE', FOUND: 'FOUND' };

// Milliseconds between beeps. 0 = continuous tone, null = silent.
export const BEEP_INTERVAL_MS = { NO_SIGNAL: null, VERY_FAR: 2200, FAR: 1500, SEARCHING: 1000, GETTING_CLOSER: 600, CLOSE: 300, VERY_CLOSE: 150, FOUND: 0 };

export const CONFIG = Object.freeze({
  minRssi: -100, maxRssi: -20, // readings outside this range are invalid and ignored
  alpha: 0.3, // exponential smoothing factor
  outlierDb: 25, // a jump bigger than this is skipped (at most twice in a row)
  staleMs: 6000, // no sample for this long => NO_SIGNAL
  trendWindowMs: 4000, trendMinSpanMs: 1500, trendDb: 3,
  dwell: 2, // a new state must be seen on 2 consecutive evaluations before it is shown
  found: -40, veryClose: -52, close: -62, searching: -85, far: -92,
});

export function classify(level, trend) {
  const c = CONFIG;
  if (level >= c.found) return 'FOUND';
  if (level >= c.veryClose) return 'VERY_CLOSE';
  if (level >= c.close) return 'CLOSE';
  if (level >= c.searching) return trend === 'closer' ? 'GETTING_CLOSER' : 'SEARCHING';
  if (level >= c.far) return 'FAR';
  return 'VERY_FAR';
}

export function createEstimator() {
  let ema = null;
  let history = [];
  let outlierRun = 0;
  let samples = 0;
  let lastSampleAt = null;
  let committed = 'NO_SIGNAL';
  let pending = null;
  let pendingCount = 0;

  function addSample(rssi, t) {
    if (!Number.isFinite(rssi) || rssi < CONFIG.minRssi || rssi > CONFIG.maxRssi) return false;
    lastSampleAt = t;
    samples += 1;
    if (ema === null) ema = rssi;
    else if (Math.abs(rssi - ema) > CONFIG.outlierDb && outlierRun < 2) { outlierRun += 1; return true; }
    else { outlierRun = 0; ema += CONFIG.alpha * (rssi - ema); }
    history.push({ t, v: ema });
    history = history.filter((p) => t - p.t <= CONFIG.trendWindowMs * 2);
    return true;
  }

  function trend(t) {
    const win = history.filter((p) => t - p.t <= CONFIG.trendWindowMs);
    if (win.length < 2) return 'unknown';
    const first = win[0];
    const last = win[win.length - 1];
    if (last.t - first.t < CONFIG.trendMinSpanMs) return 'unknown';
    const d = last.v - first.v;
    return d >= CONFIG.trendDb ? 'closer' : d <= -CONFIG.trendDb ? 'farther' : 'steady';
  }

  function evaluate(t) {
    const stale = lastSampleAt === null || t - lastSampleAt > CONFIG.staleMs;
    const tr = trend(t);
    const candidate = stale || ema === null ? 'NO_SIGNAL' : classify(ema, tr);
    if (candidate === committed) { pending = null; pendingCount = 0; }
    else if (candidate === 'NO_SIGNAL') { committed = candidate; pending = null; pendingCount = 0; }
    else {
      if (candidate === pending) pendingCount += 1; else { pending = candidate; pendingCount = 1; }
      if (pendingCount >= CONFIG.dwell || committed === 'NO_SIGNAL') { committed = candidate; pending = null; pendingCount = 0; }
    }
    return { state: committed, label: LABELS[committed], smoothedRssi: ema === null ? null : Math.round(ema), trend: tr, samples, lastSampleAt, stale };
  }

  function reset() { ema = null; history = []; outlierRun = 0; samples = 0; lastSampleAt = null; committed = 'NO_SIGNAL'; pending = null; pendingCount = 0; }
  return { addSample, evaluate, reset };
}

/** How many of the five rings are lit for a state (outermost first). */
export const LIT_RINGS = { NO_SIGNAL: 0, VERY_FAR: 1, FAR: 2, SEARCHING: 3, GETTING_CLOSER: 3, CLOSE: 4, VERY_CLOSE: 5, FOUND: 5 };
