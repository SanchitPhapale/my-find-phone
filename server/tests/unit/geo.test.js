'use strict';
// Radar geometry and the radar MODEL. Reference values were computed independently in Python.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '../../../web/js/geo.js')).href);

const A = { lat: 19.9975, lng: 73.7898 };
const NOW = Date.parse('2026-11-17T10:00:00Z');
const fix = (over = {}) => ({ lat: 19.9984, lng: 73.7898, accuracyM: 8, recordedAt: new Date(NOW - 5000).toISOString(), ...over });
const viewer = (over = {}) => ({ ...A, accuracyM: 10, at: NOW - 3000, ...over });

test('haversine distance and bearing match the independent calculation', async () => {
  const g = await load();
  const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
  near(g.haversineM(A, { lat: 19.9984, lng: 73.7898 }), 100.076, 0.01);
  near(g.bearingDeg(A, { lat: 19.9984, lng: 73.7898 }), 0, 0.01);
  near(g.haversineM(A, { lat: 19.9975, lng: 73.7993 }), 992.663, 0.05);
  near(g.bearingDeg(A, { lat: 19.9975, lng: 73.7993 }), 89.998, 0.01);
  near(g.haversineM(A, { lat: 19.076, lng: 72.8777 }), 140124.765, 1);
  near(g.bearingDeg(A, { lat: 19.076, lng: 72.8777 }), 223.163, 0.01);
  assert.equal(g.compass(0), 'N'); assert.equal(g.compass(90), 'E'); assert.equal(g.compass(223), 'SW'); assert.equal(g.compass(359), 'N');
});

test('formatDistance and radar range choice', async () => {
  const g = await load();
  assert.equal(g.formatDistance(42.4), '42 m'); assert.equal(g.formatDistance(1525.9), '1.53 km'); assert.equal(g.formatDistance(null), '-');
  assert.equal(g.chooseRangeM(10), 25); assert.equal(g.chooseRangeM(100), 250); assert.equal(g.chooseRangeM(2000), 2500);
  assert.ok(g.chooseRangeM(100) * 0.8 >= 100);
});

test('direction is only offered when it can be trusted', async () => {
  const g = await load();
  assert.deepEqual([g.assessDirection(viewer(), null, NOW).available], [false]);
  const noViewer = g.assessDirection(null, fix(), NOW);
  assert.equal(noViewer.available, false); assert.match(noViewer.reason, /Allow location/);
  assert.equal(g.assessDirection(viewer({ at: NOW - 120000 }), fix(), NOW).available, false); // your own fix is too old
  const ok = g.assessDirection(viewer(), fix(), NOW);
  assert.equal(ok.reliable, true); assert.ok(Math.abs(ok.distanceM - 100) < 1); assert.ok(ok.bearingDeg < 1 || ok.bearingDeg > 359);
  assert.ok(Math.abs(ok.errorM - Math.hypot(10, 8)) < 1e-9);
  const tooClose = g.assessDirection(viewer({ accuracyM: 60 }), fix({ accuracyM: 60 }), NOW); // 100 m apart but +-85 m error
  assert.equal(tooClose.available, true); assert.equal(tooClose.reliable, false); assert.match(tooClose.reason, /GPS error/);
  const noAcc = g.assessDirection(viewer({ accuracyM: null }), fix(), NOW);
  assert.equal(noAcc.reliable, false); assert.equal(noAcc.errorM, null);
  const stale = g.assessDirection(viewer(), fix({ recordedAt: new Date(NOW - 600000).toISOString() }), NOW);
  assert.equal(stale.toLastKnown, true); // labelled as "to the LAST KNOWN position", not the phone itself
});

test('radar model: nothing reported -> nothing is plotted', async () => {
  const g = await load();
  const m = g.buildRadarModel({ target: null, trail: [], viewer: viewer(), now: NOW });
  assert.equal(m.empty, true); assert.match(m.reason, /nothing to plot/);
});

test('radar model without your location is target-centred and has no direction', async () => {
  const g = await load();
  const m = g.buildRadarModel({ target: fix(), trail: [], viewer: null, now: NOW });
  assert.equal(m.mode, 'target-centred'); assert.equal(m.you, null);
  assert.deepEqual([m.target.x, m.target.y], [0, 0]);
  assert.equal(m.direction.available, false);
  assert.equal(m.dots.length, 0); // no history => no dots (nothing is made up)
});

test('radar model with your location places the target at its real bearing and distance', async () => {
  const g = await load();
  const m = g.buildRadarModel({ target: fix(), trail: [], viewer: viewer(), now: NOW });
  assert.equal(m.mode, 'viewer-centred');
  assert.deepEqual([m.you.x, m.you.y], [0, 0]);
  assert.ok(Math.abs(m.target.x) < 0.01);           // due north: no east/west offset
  assert.ok(m.target.y > 0 && m.target.y <= 0.8);   // north is up, inside 80% of the radius
  assert.ok(Math.abs(Math.hypot(m.target.x, m.target.y) * m.rangeM - 100) < 1); // plotted distance equals real distance
  assert.equal(m.target.fresh, true);
  const east = g.buildRadarModel({ target: fix({ lat: 19.9975, lng: 73.7993 }), viewer: viewer(), now: NOW });
  assert.ok(east.target.x > 0 && Math.abs(east.target.y) < 0.01); // due east is to the right
});

test('dots are the target\'s REAL past positions: same input, same output, older ones excluded when out of range', async () => {
  const g = await load();
  const trail = [
    fix({ lat: 19.9980, recordedAt: new Date(NOW - 60000).toISOString() }),
    fix({ lat: 19.9982, recordedAt: new Date(NOW - 30000).toISOString() }),
    fix({ lat: 19.0, lng: 72.0, recordedAt: new Date(NOW - 20000).toISOString() }), // far away: outside the range
    fix(), // the latest = the target itself, not repeated as a dot
  ];
  const a = g.buildRadarModel({ target: fix(), trail, viewer: viewer(), now: NOW });
  const b = g.buildRadarModel({ target: fix(), trail, viewer: viewer(), now: NOW });
  assert.deepEqual(a, b); // no randomness anywhere
  assert.equal(a.dots.length, 2); assert.equal(a.outsideCount, 1);
  assert.deepEqual(a.dots.map((d) => d.ageS), [60, 30]);
});

test('Bluetooth data is shown only if it was provided, and never changes the GPS position', async () => {
  const g = await load();
  const without = g.buildRadarModel({ target: fix(), viewer: viewer(), now: NOW });
  assert.equal(without.ble, null);
  const withBle = g.buildRadarModel({ target: fix(), viewer: viewer(), ble: { state: 'CLOSE', rssi: -58, ageSeconds: 2 }, now: NOW });
  assert.deepEqual(withBle.ble, { state: 'CLOSE', rssi: -58, ageSeconds: 2 });
  assert.deepEqual(withBle.target, without.target);
});

test('a target fix older than 2 minutes is marked not fresh (never presented as live)', async () => {
  const g = await load();
  const m = g.buildRadarModel({ target: fix({ recordedAt: new Date(NOW - 10 * 60000).toISOString() }), viewer: viewer(), now: NOW });
  assert.equal(m.target.fresh, false); assert.equal(m.direction.toLastKnown, true);
});
