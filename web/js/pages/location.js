import { mountShell, reportError } from '../shell.js';
import { api } from '../api.js';
import { $, h, clear, timeAgo, formatDateTime, toast, getSelectedDeviceId, deviceSelect } from '../ui.js';
import { createMap } from '../map.js';
import { connectRealtime } from '../realtime.js';
import { saveSnapshot, loadSnapshot } from '../offlineCache.js';

if (!mountShell({ requireAuth: true })) throw new Error('redirecting');

let deviceId = null;
let cur = null; // last /api/location/:id answer
let trail = []; // oldest -> newest
let timer = null;
let offlineSince = null;
const map = createMap($('#map'));

const LABEL = { LIVE: 'LIVE LOCATION', LAST_KNOWN: 'LAST KNOWN LOCATION', NONE: 'NO LOCATION YET' };

async function init() {
  const { devices } = await api('/api/devices');
  if (!devices.length) { clear($('#current')).append(h('div', { class: 'empty', text: 'No phones registered yet.' })); $('#tracking-status').textContent = 'Register a phone first.'; return; }
  deviceId = getSelectedDeviceId(devices);
  $('#device-slot').append(deviceSelect(devices, deviceId, (id) => { deviceId = id; cur = null; trail = []; load(); }));
  connectRealtime({
    'location:update': (p) => { if (p.deviceId === deviceId && cur) onLivePoint(p); },
    'device:status': (p) => { if (p.deviceId === deviceId) load(); },
  });
  await load();
}

function schedule() {
  clearTimeout(timer);
  const tracking = cur && cur.tracking && cur.tracking.active;
  timer = setTimeout(load, tracking ? 5000 : 30000); // refresh fast while tracking; sockets give instant updates when available
}

async function load() {
  try {
    const [c, hist] = await Promise.all([api(`/api/location/${deviceId}`), api(`/api/location/${deviceId}/history?limit=100`)]);
    cur = c; offlineSince = null;
    trail = hist.points.slice().reverse().filter((p) => Date.now() - new Date(p.recordedAt).getTime() < 3 * 3600 * 1000);
    saveSnapshot(`location:${deviceId}`, { cur: c, points: hist.points });
    render(hist.points, false);
  } catch (e) {
    if (e.code === 'NETWORK') {
      const snap = loadSnapshot(`location:${deviceId}`);
      if (snap) { cur = { ...snap.data.cur, kind: 'LAST_KNOWN', tracking: { active: false } }; offlineSince = snap.at; render(snap.data.points, true); }
      else reportError(e);
    } else reportError(e);
  }
  schedule();
}

function onLivePoint(p) {
  cur.location = { ...(cur.location || {}), lat: p.lat, lng: p.lng, recordedAt: p.recordedAt };
  trail.push({ lat: p.lat, lng: p.lng, recordedAt: p.recordedAt });
  renderCurrent(); renderMap();
}

function render(points, savedCopy) {
  renderCurrent();
  renderMap();
  renderTracking();
  renderHistory(points);
  if (savedCopy) $('#current').prepend(h('p', { class: 'note warn', text: `Offline: showing information saved ${timeAgo(offlineSince)}. It may be out of date.` }));
}

function renderCurrent() {
  const c = cur;
  const box = clear($('#current'));
  box.append(h('div', { class: 'row' },
    h('span', { class: `badge ${c.kind === 'LIVE' ? 'online' : c.kind === 'NONE' ? 'offline' : 'warn'}`, text: LABEL[c.kind] }),
    h('span', { class: `badge ${c.deviceOnline ? 'online' : 'offline'}`, text: c.deviceOnline ? 'Phone online' : 'Phone offline' })));
  if (!c.location) {
    box.append(h('p', { class: 'note warn', text: c.locationPermission === 'denied' ? 'The phone reported that location permission is denied, so it cannot share a location.' : 'The phone has not shared a location yet. Open the Android app, grant location permission, and let it contact the server.' }));
    return;
  }
  const l = c.location;
  box.append(h('dl', { class: 'kv' },
    h('dt', { text: 'Coordinates' }), h('dd', { class: 'mono', text: `${Number(l.lat).toFixed(5)}, ${Number(l.lng).toFixed(5)}` }),
    h('dt', { text: 'Measured' }), h('dd', { text: `${formatDateTime(l.recordedAt)} (${timeAgo(l.recordedAt)})` }),
    h('dt', { text: 'Accuracy' }), h('dd', { text: l.accuracyM != null ? `about ±${Math.round(l.accuracyM)} m` : 'not reported' }),
    h('dt', { text: 'Source' }), h('dd', { text: l.source || 'unknown' }),
    h('dt', { text: 'Location permission' }), h('dd', { text: c.locationPermission })));
  if (c.locationPermission === 'approximate') box.append(h('p', { class: 'note warn', text: 'The phone only allows approximate location. In Android settings give My Find Phone "Precise" location for accurate results.' }));
  if (c.kind === 'LAST_KNOWN') box.append(h('p', { class: 'note', text: 'This is where the phone last reported itself - not necessarily where it is now.' }));
}

function renderMap() {
  const l = cur && cur.location;
  if (!l) { map.clear(); $('#map-link').textContent = ''; return; }
  map.show();
  map.setPosition(Number(l.lat), Number(l.lng), l.accuracyM, trail.slice(-100));
  const lat = Number(l.lat); const lng = Number(l.lng);
  clear($('#map-link')).append(h('a', { href: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`, target: '_blank', rel: 'noopener noreferrer', text: 'Open in OpenStreetMap' }), ' - the blue line is the path of recent positions.');
}

function renderTracking() {
  const t = cur.tracking || { active: false };
  const box = $('#tracking-status');
  box.className = 'note';
  if (!t.active) { box.textContent = 'Live tracking is off. Press "Track" to ask the phone for frequent positions.'; return; }
  const left = Math.max(0, Math.round((new Date(t.until) - Date.now()) / 1000));
  const lastFix = cur.location ? timeAgo(cur.location.recordedAt) : 'no fix yet';
  if (t.receivingLive) box.textContent = `Tracking ON - the phone is sending live positions (last fix ${lastFix}). ${Math.floor(left / 60)} min ${left % 60} s left.`;
  else { box.className = 'note warn'; box.textContent = `Tracking requested, but the phone has not sent a fresh position yet (last fix: ${lastFix}). It must be online with the findable service running and location permission. ${Math.floor(left / 60)} min left.`; }
}

function renderHistory(points) {
  const box = clear($('#history'));
  if (!points.length) { box.append(h('div', { class: 'empty', text: 'No location history stored. (History can be switched off in Settings.)' })); return; }
  box.append(h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Measured', 'Latitude', 'Longitude', 'Accuracy', 'Source'].map((x) => h('th', { text: x })))),
    h('tbody', {}, points.slice(0, 60).map((p) => h('tr', {}, h('td', { text: formatDateTime(p.recordedAt) }), h('td', { class: 'mono', text: Number(p.lat).toFixed(5) }), h('td', { class: 'mono', text: Number(p.lng).toFixed(5) }), h('td', { text: p.accuracyM != null ? `±${Math.round(p.accuracyM)} m` : '-' }), h('td', { text: p.source })))))));
}

async function startTracking(seconds) {
  try {
    const r = await api(`/api/devices/${deviceId}/tracking`, { method: 'POST', body: { durationSeconds: seconds } });
    toast(r.note, r.deviceOnline ? 'info' : 'error', 7000);
    await load();
  } catch (e) { reportError(e); }
}

$('#trk-5').addEventListener('click', () => startTracking(300));
$('#trk-15').addEventListener('click', () => startTracking(900));
$('#trk-30').addEventListener('click', () => startTracking(1800));
$('#trk-stop').addEventListener('click', async () => {
  try { await api(`/api/devices/${deviceId}/tracking`, { method: 'DELETE' }); toast('Tracking stopped'); await load(); } catch (e) { reportError(e); }
});

init().catch(reportError);
