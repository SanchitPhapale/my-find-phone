'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

const load = () => import(pathToFileURL(path.join(__dirname, '../../../web/js/map.js')).href);

test('web-mercator projection matches the standard tile maths', async () => {
  const { projectPoint } = await load();
  const o = projectPoint(0, 0, 1);
  assert.ok(Math.abs(o.x - 256) < 1e-6 && Math.abs(o.y - 256) < 1e-6); // equator/meridian is the centre of a 2x2 tile world
  // Nashik, India at zoom 16. Reference values from the OSM slippy-map formula, computed independently in Python.
  const p = projectPoint(19.9975, 73.7898, 16);
  assert.equal(Math.floor(p.x / 256), 46201);
  assert.equal(Math.floor(p.y / 256), 29051);
});
