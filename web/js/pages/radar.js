import { mountShell, reportError } from '../shell.js';
import { api } from '../api.js';
import { $, h, clear, timeAgo, toast, getSelectedDeviceId, deviceSelect, formatDateTime } from '../ui.js';
import { buildRadarModel, formatDistance, compass } from '../geo.js';
import { createRadarView } from '../radarView.js';
import { connectRealtime } from '../realtime.js';

if (!mountShell({ requireAuth: true })) throw new Error('redirecting');

const view = createRadarView($('#radar'));
let device = null; // /api/devices/:id answer (device dto)
let cur = null; // /api/location/:id answer
let trail = []; // real recorded positions, oldest first
let ble = null; // fresh Bluetooth sighting relayed by an Android finder phone, or null
let viewer = null; // THIS device's own position (only if the user allowed it)
let viewerWatch = null;
let timer = null;
let deviceId = null;

async function init() {
  const { devices } = await api('/api/devices');
  if (!devices.length) { clear($('#target-info')).append(h('div', { class: 'empty', text: 'No phones registered yet. Connect one from the "This phone" page or the Android app.' })); return; }
  deviceId = getSelectedDeviceId(devices);
  $('#device-slot').append(deviceSelect(devices, deviceId, (id) => { deviceId = id; device = null; cur = null; trail = []; ble = null; load(); }));
  connectRealtime({
    'location:update': (p) => { if (p.deviceId === deviceId && cur) { cur.location = { ...(cur.location || {}), lat: p.lat, lng: p.lng, recordedAt: p.recordedAt }; trail.push({ lat: p.lat, lng: p.lng, recordedAt: p.recordedAt }); draw(); } },
    'ble:update': (p) => { if (p.deviceId === deviceId) { ble = { state: p.state, rssi: p.rssi, ageSeconds: p.ageSeconds, at: Date.now() }; draw(); } },
    'device:heartbeat': (d) => { if (d.id === deviceId && device) { device = { ...device, ...d }; draw(); } },
    'device:status': (p) => { if (p.deviceId === deviceId) load(); },
  });
  setInterval(draw, 1000); // keeps "x seconds ago" and fading honest between server updates
  await load();
}

async function load() {
  clearTimeout(timer);
  try {
    const [d, c, hist, b] = await Promise.all([api(`/api/devices/${deviceId}`), api(`/api/location/${deviceId}`), api(`/api/location/${deviceId}/history?limit=80`), api(`/api/finder/${deviceId}/sighting`)]);
    device = d.device; cur = c; trail = hist.points.slice().reverse();
    ble = b.sighting ? { ...b.sighting, at: Date.now() - b.sighting.ageSeconds * 1000 } : null;
    $('#rd-find').setAttribute('href', `find.html?device=${deviceId}`);
    draw();
  } catch (e) { reportError(e); }
  timer = setTimeout(load, cur && cur.tracking && cur.tracking.active ? 4000 : 15000);
}

const row = (k, v) => [h('dt', { text: k }), h('dd', { text: v })];
const bleFresh = () => (ble && (Date.now() - ble.at) / 1000 + (ble.ageSeconds || 0) <= 15 ? { state: ble.state, rssi: ble.rssi, ageSeconds: Math.round((Date.now() - ble.at) / 1000 + (ble.ageSeconds || 0)) } : null);

function draw() {
  if (!device || !cur) return;
  const target = cur.location ? { lat: Number(cur.location.lat), lng: Number(cur.location.lng), accuracyM: cur.location.accuracyM, recordedAt: cur.location.recordedAt } : null;
  const model = buildRadarModel({ target, trail: trail.map((p) => ({ lat: Number(p.lat), lng: Number(p.lng), recordedAt: p.recordedAt })), viewer, ble: bleFresh(), now: Date.now() });
  view.update(model);
  renderStrip(model);
  renderTarget();
  renderDirection(model);
  renderBle(model);
  $('#radar-note').textContent = model.empty ? model.reason : (model.mode === 'viewer-centred' ? `Centred on you. Outer ring = ${formatDistance(model.rangeM)}. North is up.` : `Centred on the phone's last report (your own location is not shared, so there is no direction to it). Outer ring = ${formatDistance(model.rangeM)}. North is up.`) + (model.outsideCount ? ` ${model.outsideCount} older position(s) are outside this range.` : '');
}

function pill(text, kind) { return h('span', { class: `badge ${kind}`, text }); }

function renderStrip(model) {
  const box = clear($('#status-strip'));
  const loc = cur.location;
  const gps = !loc ? pill('GPS: no position yet', 'offline') : model.target && model.target.fresh ? pill(`GPS: LIVE ${timeAgo(loc.recordedAt)}`, 'online') : pill(`GPS: LAST KNOWN ${timeAgo(loc.recordedAt)}`, 'warn');
  const b = bleFresh();
  box.append(
    pill(device.online ? 'Phone ONLINE' : 'Phone OFFLINE', device.online ? 'online' : 'offline'),
    gps,
    pill(b ? `Bluetooth: ${b.state.replace('_', ' ')} (${b.rssi} dBm, ${b.ageSeconds} s ago)` : 'Bluetooth: no detection', b ? 'online' : 'offline'),
    cur.tracking && cur.tracking.active ? pill(cur.tracking.receivingLive ? 'Live tracking: receiving' : 'Live tracking: waiting for the phone', cur.tracking.receivingLive ? 'online' : 'warn') : pill('Live tracking: off', 'offline'),
    device.lost ? pill('Lost Mode', 'lost') : null
  );
}

function renderTarget() {
  const box = clear($('#target-info'));
  const l = cur.location;
  box.append(h('div', { class: 'row' }, h('strong', { text: device.name }), h('span', { class: 'badge', text: device.platform === 'pwa' ? 'Website phone' : 'Android app' })),
    h('dl', { class: 'kv' },
      ...row('Last seen', device.lastSeenAt ? `${timeAgo(device.lastSeenAt)} (${formatDateTime(device.lastSeenAt)})` : 'never'),
      ...row('Battery', device.battery ? `${device.battery.level}%${device.battery.charging ? ' (charging)' : ''} - reported ${timeAgo(device.battery.at)}` : 'not reported by this phone'),
      ...row('Position', l ? `${Number(l.lat).toFixed(5)}, ${Number(l.lng).toFixed(5)}` : 'none reported'),
      ...row('Measured', l ? timeAgo(l.recordedAt) : '-'),
      ...row('Accuracy', l && l.accuracyM != null ? `about ±${Math.round(l.accuracyM)} m` : 'not reported'),
      ...row('Source', l ? (l.source === 'browser' ? 'website (GPS or Wi-Fi - the browser does not say)' : l.source) : '-'),
      ...row('Location permission', device.locationPermission === 'approximate' ? 'approximate only' : device.locationPermission)));
}

function renderDirection(model) {
  const box = clear($('#direction-info'));
  $('#viewer-toggle').textContent = viewerWatch !== null ? 'Stop using my location' : 'Use my location on this device';
  if (model.empty) { box.append(h('p', { class: 'muted', text: model.reason })); return; }
  const d = model.direction;
  if (!d.available) { box.append(h('p', { class: 'note', text: d.reason })); return; }
  if (!d.reliable) { box.append(h('p', { class: 'note warn', text: d.reason })); return; } // no numbers when they cannot be trusted
  box.append(h('dl', { class: 'kv' },
    ...row(d.toLastKnown ? 'Distance to LAST KNOWN position' : 'Distance', `${formatDistance(d.distanceM)} (±${Math.round(d.errorM)} m)`),
    ...row('Direction', `${Math.round(d.bearingDeg)}° ${compass(d.bearingDeg)} (north = 0°)`)));
  if (d.toLastKnown) box.append(h('p', { class: 'note warn', text: 'The phone has not reported for over 2 minutes, so this points to where it WAS, not necessarily where it is.' }));
}

function renderBle(model) {
  const box = clear($('#ble-info'));
  const b = model.empty ? null : model.ble;
  box.append(b
    ? h('p', {}, h('strong', { text: `${b.state.replace('_', ' ')} (${b.rssi} dBm)` }), ` - measured by one of your Android phones ${b.ageSeconds} s ago and relayed here. Approximate proximity only: no distance, no direction.`)
    : h('p', { class: 'muted', text: 'No fresh Bluetooth detection. A website cannot scan Bluetooth itself. To see it here, open the Android app on a second phone, choose "Find a phone nearby" and start scanning while it has internet.' }));
}

function startViewer() {
  if (!('geolocation' in navigator)) { toast('This browser cannot share its location.', 'error'); return; }
  viewerWatch = navigator.geolocation.watchPosition(
    (pos) => { viewer = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracyM: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null, at: Date.now() }; draw(); },
    (err) => { viewerWatch = null; toast(err.code === 1 ? 'Location permission was denied on this device.' : 'This device could not get its location.', 'error'); draw(); },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  draw();
}
function stopViewer() { if (viewerWatch !== null) navigator.geolocation.clearWatch(viewerWatch); viewerWatch = null; viewer = null; draw(); }
$('#viewer-toggle').addEventListener('click', () => (viewerWatch !== null ? stopViewer() : startViewer()));

$('#rd-track').addEventListener('click', async () => {
  try { const r = await api(`/api/devices/${deviceId}/tracking`, { method: 'POST', body: { durationSeconds: 300 } }); $('#rd-msg').textContent = r.note; await load(); } catch (e) { reportError(e); }
});

init().catch(reportError);
