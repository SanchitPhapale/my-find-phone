import { mountShell, reportError } from '../shell.js';
import { api } from '../api.js';
import { $, h, clear, toast, confirmDialog, timeAgo } from '../ui.js';
import { loadCredentials, forgetCredentials, registerThisBrowser, makeDeviceApi } from '../deviceClient.js';
import { createAlarm } from '../alarm.js';
import { shouldSendFix, fixToPayload, pollOnce, buildHeartbeat, describeBrowser } from '../tracker.js';
import { enablePush, pushSupported } from '../pwa.js';

if (!mountShell({ requireAuth: true })) throw new Error('redirecting');

const alarm = createAlarm();
let creds = loadCredentials();
let deviceApi = creds ? makeDeviceApi(creds) : null;
let sharing = false;
let watchId = null;
let wakeLock = null;
let lastSentMs = 0;
let trackingActive = false;
let lastFixAt = null;
let lastFixAccuracy = null;
let lastHeartbeatAt = null;
let permission = 'unknown';
let battery = null;
let audioState = alarm.supported() ? 'not enabled' : 'unsupported';
const log = [];

const HANDLED = 'mfp_handled_cmds';
const hasHandled = (id) => { try { return (JSON.parse(localStorage.getItem(HANDLED) || '[]')).includes(id); } catch { return false; } };
const markHandled = (id) => { let l = []; try { l = JSON.parse(localStorage.getItem(HANDLED) || '[]'); } catch { /* ignore */ } localStorage.setItem(HANDLED, JSON.stringify([...l, id].slice(-50))); };

// Lost Mode: the owner's message and number, shown to whoever has this phone. Only what the server sent.
function showLost(lm) {
  const box = $('#tp-lost');
  box.hidden = !(lm && lm.active);
  if (lm && lm.active) box.textContent = `THIS PHONE IS LOST. ${lm.message || ''}${lm.contactPhone ? ` Please call: ${lm.contactPhone}` : ''}`;
}

function addLog(text, kind = '') {
  log.unshift({ text, kind, at: new Date() });
  log.length = Math.min(log.length, 25);
  const ul = clear($('#tp-log'));
  for (const e of log) ul.append(h('li', { class: e.kind }, h('span', { text: e.text }), h('span', { class: 'when', text: e.at.toLocaleTimeString() })));
}

function render() {
  const registered = Boolean(creds);
  $('#tp-register-box').hidden = registered;
  $('#tp-disconnect').hidden = !registered;
  $('#tp-controls').hidden = !registered;
  const box = $('#tp-status');
  box.className = registered ? 'note' : 'note warn';
  box.textContent = registered ? `Connected as "${creds.name}". Registered ${timeAgo(creds.registeredAt)}.` : 'This phone is not connected to your account yet.';
  $('#tp-start').hidden = sharing; $('#tp-stop').hidden = !sharing;
  if (!registered) return;
  const dl = clear($('#tp-facts'));
  const add = (k, v) => dl.append(h('dt', { text: k }), h('dd', { text: v }));
  add('Sharing', sharing ? (document.visibilityState === 'visible' ? 'ON' : 'ON - page hidden, Chrome may pause it') : 'off');
  add('Location permission', permission);
  add('Last position sent', lastFixAt ? `${timeAgo(lastFixAt)}${lastFixAccuracy != null ? ` (±${Math.round(lastFixAccuracy)} m)` : ''}` : 'none yet');
  add('Live tracking asked by owner', trackingActive ? 'YES (sending about every 10 s)' : 'no');
  add('Last contact with server', lastHeartbeatAt ? timeAgo(lastHeartbeatAt) : 'none yet');
  add('Battery', battery ? `${Math.round(battery.level * 100)}%${battery.charging ? ' (charging)' : ''}` : 'not provided by this browser');
  add('Sound for ringing', audioState === 'running' ? 'ready' : audioState);
  add('Screen kept on', wakeLock ? 'yes' : 'no');
}

// ------------------------------------------------------------------ pairing
$('#tp-register').addEventListener('click', async (e) => {
  const btn = e.currentTarget; btn.disabled = true;
  try {
    const b = describeBrowser(navigator.userAgent);
    const r = await registerThisBrowser({ name: $('#tp-name').value.trim() || 'My phone (website)', osVersion: b.osVersion, model: b.model });
    creds = r.creds; deviceApi = makeDeviceApi(creds);
    addLog('Connected to your account. The secret is saved only in this browser.', 'done');
    toast('This phone is connected.', 'success');
  } catch (err) { reportError(err); }
  btn.disabled = false; render();
});

$('#tp-disconnect').addEventListener('click', async () => {
  const ok = await confirmDialog({ title: 'Disconnect this phone?', body: 'It stops sharing and is removed from your account. You can connect it again later.', confirmText: 'Disconnect', danger: true });
  if (!ok) return;
  stopSharing();
  try { await api(`/api/devices/${creds.deviceId}`, { method: 'DELETE' }); } catch (err) { reportError(err); }
  forgetCredentials(); creds = null; deviceApi = null; addLog('Disconnected.'); render();
});

// ------------------------------------------------------------------ sharing
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function heartbeat() {
  try { battery = navigator.getBattery ? await navigator.getBattery() : null; } catch { battery = null; }
  try { if (navigator.permissions) permission = (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted' ? 'granted' : permission; } catch { /* not supported */ }
  const res = await deviceApi('POST', '/api/device-link/heartbeat', buildHeartbeat({ battery, locationPermission: permission, userAgent: navigator.userAgent }));
  lastHeartbeatAt = new Date();
  trackingActive = Boolean(res.tracking && res.tracking.active);
  showLost(res.lostMode);
}

async function pollLoop() {
  let backoff = 3000;
  while (sharing) {
    try {
      const out = await pollOnce({ api: deviceApi, hasHandled, markHandled, alarm, vibrate: (ms) => (navigator.vibrate ? navigator.vibrate(ms) : false), now: () => Date.now() }, (s) => { trackingActive = Boolean(s.tracking && s.tracking.active); showLost(s.lostMode); });
      lastHeartbeatAt = new Date(); backoff = 3000;
      for (const o of out) {
        if (o.outcome === 'executed') addLog(`${o.type}: the phone confirmed it was carried out.`, 'done');
        else if (o.outcome === 'failed') addLog(`${o.type} FAILED: ${o.reason}`, 'bad');
        else if (o.outcome === 'ack-failed' || o.outcome === 'result-not-sent') addLog(`${o.type}: ${o.outcome} (${o.error})`, 'bad');
      }
    } catch (e) {
      if (e.code === 'DEVICE_UNAUTHENTICATED') { addLog('This phone was removed from your account.', 'bad'); forgetCredentials(); creds = null; stopSharing(); render(); return; }
      addLog(`Cannot reach the server: ${e.message}`, 'bad');
      await sleep(backoff); backoff = Math.min(backoff * 2, 30000);
    }
    render();
  }
}

async function onPosition(pos) {
  lastFixAt = new Date(pos.timestamp); lastFixAccuracy = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null;
  const now = Date.now();
  if (!shouldSendFix({ fixTimestampMs: pos.timestamp, accuracyM: lastFixAccuracy, nowMs: now, lastSentMs, trackingActive })) { render(); return; }
  lastSentMs = now;
  try { await deviceApi('POST', '/api/device-link/location', fixToPayload(pos)); }
  catch (e) { addLog(e.status === 400 ? `Server rejected the position (check this phone's date and time): ${e.message}` : `Position not sent: ${e.message}`, 'bad'); }
  render();
}

function onPositionError(err) {
  const msg = { 1: 'Location permission was denied. Allow location for this site in Chrome (lock icon > Permissions) and press Start sharing again.', 2: 'This phone could not determine its position (is Location switched on?).', 3: 'Getting a position timed out. Go outside or check that Location is on.' }[err.code] || 'Location error.';
  permission = err.code === 1 ? 'denied' : permission;
  addLog(msg, 'bad'); render();
}

async function acquireWakeLock() {
  try { if ('wakeLock' in navigator && $('#tp-wake').checked && document.visibilityState === 'visible') { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; render(); }); } } catch { wakeLock = null; }
}

async function startSharing() {
  if (!creds) return;
  if (!('geolocation' in navigator)) { addLog('This browser cannot share its location.', 'bad'); return; }
  sharing = true; lastSentMs = 0;
  watchId = navigator.geolocation.watchPosition((p) => { permission = 'granted'; onPosition(p); }, onPositionError, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  await acquireWakeLock();
  addLog('Started sharing. Keep this page open.', 'done');
  render();
  try { await heartbeat(); } catch (e) { addLog(`Cannot reach the server: ${e.message}`, 'bad'); }
  render();
  setTimeout(function beat() { if (!sharing) return; heartbeat().catch(() => {}).finally(() => { render(); setTimeout(beat, 60000); }); }, 60000);
  pollLoop();
}

function stopSharing() {
  sharing = false;
  if (watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  alarm.stop();
  render();
}

$('#tp-start').addEventListener('click', () => startSharing());
$('#tp-stop').addEventListener('click', () => { stopSharing(); addLog('Stopped sharing.'); });
$('#tp-ring-enable').addEventListener('click', async () => { audioState = await alarm.unlock(); addLog(audioState === 'running' ? 'Ringing is enabled until this page is closed.' : `Sound could not be enabled (${audioState}).`, audioState === 'running' ? 'done' : 'bad'); render(); });
$('#tp-ring-test').addEventListener('click', () => { const why = alarm.start(2); if (why) addLog(`Test sound failed: ${why}`, 'bad'); else addLog('Test sound started for 2 seconds.'); });
$('#tp-push').addEventListener('click', async () => {
  if (!pushSupported()) { toast('Notifications need HTTPS and Chrome/Edge.', 'error'); return; }
  try { await enablePush(creds.deviceId); toast('This phone will get an alert when you ask it to ring.', 'success'); } catch (e) { reportError(e); }
});
$('#tp-wake').addEventListener('change', () => { if ($('#tp-wake').checked) acquireWakeLock(); else if (wakeLock) wakeLock.release().catch(() => {}); });
document.addEventListener('visibilitychange', () => { if (sharing) { if (document.visibilityState === 'visible') acquireWakeLock(); addLog(document.visibilityState === 'visible' ? 'Page visible again.' : 'Page hidden: Chrome may pause location sharing until you come back.'); render(); } });

render();
if (creds) addLog('Connected. Press "Start sharing" to begin.');
