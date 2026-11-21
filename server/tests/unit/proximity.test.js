'use strict';
// Tests the website's proximity logic (web/js/proximity.js). The Kotlin version must follow the same rules.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

const load = () => import(pathToFileURL(path.join(__dirname, '../../../web/js/proximity.js')).href);

function feed(est, rssi, fromMs, seconds, step = 500) {
  let last;
  for (let t = fromMs; t < fromMs + seconds * 1000; t += step) { est.addSample(rssi, t); last = est.evaluate(t); }
  return last;
}

test('no samples => NO_SIGNAL', async () => {
  const { createEstimator } = await load();
  assert.equal(createEstimator().evaluate(1000).state, 'NO_SIGNAL');
});

test('invalid readings are ignored', async () => {
  const { createEstimator } = await load();
  const e = createEstimator();
  assert.equal(e.addSample(127, 0), false);
  assert.equal(e.addSample(-120, 0), false);
  assert.equal(e.addSample(NaN, 0), false);
  assert.equal(e.evaluate(100).state, 'NO_SIGNAL');
});

test('steady levels map to the documented states', async () => {
  const { createEstimator } = await load();
  const cases = [[-35, 'FOUND'], [-48, 'VERY_CLOSE'], [-58, 'CLOSE'], [-75, 'SEARCHING'], [-88, 'FAR'], [-96, 'VERY_FAR']];
  for (const [rssi, expected] of cases) assert.equal(feed(createEstimator(), rssi, 0, 8).state, expected, `${rssi} dBm`);
});

test('rising signal in mid range reports GETTING_CLOSER', async () => {
  const { createEstimator } = await load();
  const e = createEstimator();
  let r;
  for (let i = 0; i < 16; i++) { e.addSample(-84 + i * 1.2, i * 500); r = e.evaluate(i * 500); }
  assert.equal(r.trend, 'closer');
  assert.equal(r.state, 'GETTING_CLOSER');
});

test('a single wild spike does not change the state (outlier + smoothing)', async () => {
  const { createEstimator } = await load();
  const e = createEstimator();
  feed(e, -75, 0, 6);
  e.addSample(-30, 6000);
  assert.equal(e.evaluate(6100).state, 'SEARCHING');
});

test('signal lost for more than 6 s => NO_SIGNAL', async () => {
  const { createEstimator } = await load();
  const e = createEstimator();
  feed(e, -60, 0, 5);
  assert.equal(e.evaluate(5000 + 7000).state, 'NO_SIGNAL');
});

test('beep cadence is faster when closer and FOUND is continuous', async () => {
  const { BEEP_INTERVAL_MS: B } = await load();
  assert.ok(B.VERY_FAR > B.FAR && B.FAR > B.SEARCHING && B.SEARCHING > B.GETTING_CLOSER && B.GETTING_CLOSER > B.CLOSE && B.CLOSE > B.VERY_CLOSE && B.VERY_CLOSE > 0);
  assert.equal(B.FOUND, 0);
  assert.equal(B.NO_SIGNAL, null);
});
