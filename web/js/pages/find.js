import { mountShell, reportError } from '../shell.js';
import { api } from '../api.js';
import { $, h, clear, timeAgo, statusBadges, uuid, toast, getSelectedDeviceId, rememberDevice, deviceSelect } from '../ui.js';
import { createEstimator, LABELS } from '../proximity.js';
import { createBeeper } from '../beep.js';
import { createFinderSvg, updateFinder } from '../finderView.js';

if (!mountShell({ requireAuth: true })) throw new Error('redirecting');

let devices = [];
let device = null;
let pollTimer = null;

// ---------- phone selection ----------
async function init() {
  try { devices = (await api('/api/devices')).devices; } catch (e) { $('#main-content').append(h('div', { class: 'note bad', text: e.message })); return; }
  if (!devices.length) { clear($('#device-slot')).append(h('div', { class: 'empty', text: 'No phones registered yet. Register one from the Android app first.' })); $('#controls').hidden = true; return; }
  const id = getSelectedDeviceId(devices);
  $('#device-slot').append(deviceSelect(devices, id, select));
  select(id);
  setInterval(refreshDevice, 15000);
}

function select(id) {
  rememberDevice(id);
  device = devices.find((d) => d.id === id);
  clearTimeout(pollTimer);
  clear($('#cmd-panel'));
  renderDevice();
}

async function refreshDevice() {
  try { const r = await api(`/api/devices/${device.id}`); device = { ...device, ...r.device }; devices = devices.map((d) => (d.id === device.id ? device : d)); renderDevice(); } catch { /* keep last known state */ }
}

function renderDevice() {
  const box = clear($('#device-status'));
  box.append(h('div', { class: 'row' }, h('strong', { text: device.name }), ...statusBadges(device), h('span', { class: 'muted', text: `last seen ${timeAgo(device.lastSeenAt)}` })));
  if (device.platform === 'pwa') box.append(h('p', { class: 'note', text: 'This is a website phone. It can ring only while its "This phone" page is open with sound enabled, and a ring is reported as done only after that page confirms the sound started. The Android app is more reliable.' }));
  if (!device.online) box.append(h('p', { class: 'note warn', text: 'This phone has not contacted the server in the last minute, so it may be offline, out of battery, or the app may be stopped. Commands will be queued and expire if the phone does not fetch them in time.' }));
}

// ---------- remote commands (Ring / Stop / Vibrate) ----------
const STEPS = [['accepted', 'Accepted by server'], ['queued', 'Queued'], ['delivered', 'Delivered to phone'], ['acknowledged', 'Acknowledged by phone'], ['executed', 'Executed on phone']];

function renderCommand(cmd) {
  const reached = new Map((cmd.history || []).map((x) => [x.status, x.at]));
  const bad = cmd.status === 'failed' || cmd.status === 'expired';
  const items = STEPS.map(([s, label]) => h('li', { class: reached.has(s) ? 'done' : 'pending' }, h('span', { text: reached.has(s) ? '✓' : '·', 'aria-hidden': 'true' }), h('span', { text: label }), h('span', { class: 'when', text: reached.has(s) ? new Date(reached.get(s)).toLocaleTimeString() : '' })));
  if (bad) items.push(h('li', { class: 'bad' }, h('span', { text: '✕', 'aria-hidden': 'true' }), h('span', { text: cmd.status === 'failed' ? `Failed${cmd.failureReason ? `: ${cmd.failureReason}` : ''}` : 'Expired before the phone completed it' })));
  clear($('#cmd-panel')).append(h('h3', { text: `${cmd.type.replace('_', ' ')} command` }), h('ul', { class: 'timeline' }, items), h('p', { class: 'muted', text: cmd.meaning }));
}

async function track(cmdId) {
  clearTimeout(pollTimer);
  const stop = Date.now() + 5 * 60 * 1000;
  const tick = async () => {
    try {
      const { command } = await api(`/api/devices/${device.id}/commands/${cmdId}`);
      renderCommand(command);
      if (['executed', 'failed', 'expired'].includes(command.status) || Date.now() > stop) return;
    } catch (e) { if (e.status === 404) return; }
    pollTimer = setTimeout(tick, 1500);
  };
  tick();
}

async function send(kind, btn) {
  btn.disabled = true;
  try {
    const r = await api(`/api/devices/${device.id}/${kind}`, { method: 'POST', body: {}, headers: { 'Idempotency-Key': uuid() } });
    renderCommand(r.command);
    toast(r.note, r.deviceOnline ? 'info' : 'error', 6000); // never claims the phone is ringing - only that it was queued
    track(r.command.id);
  } catch (e) { reportError(e); }
  finally { btn.disabled = false; }
}

$('#btn-ring').addEventListener('click', (e) => send('ring', e.currentTarget));
$('#btn-stop').addEventListener('click', (e) => send('stop-ring', e.currentTarget));
$('#btn-vibrate').addEventListener('click', (e) => send('vibrate', e.currentTarget));

// ---------- proximity finder (display + audio) ----------
const svg = createFinderSvg();
$('#finder-slot').append(svg);
const estimator = createEstimator();
const beeper = createBeeper();
let lastSampleAt = null;
let simTimer = null; // declared BEFORE tick() first runs (a later `let` would be unusable at that point)

function tick() {
  const r = estimator.evaluate(Date.now());
  updateFinder(svg, r.state);
  const stateEl = $('#finder-state');
  stateEl.textContent = r.label;
  stateEl.dataset.state = r.state;
  $('#ro-rssi').textContent = r.smoothedRssi === null ? '-' : `${r.smoothedRssi} dBm`;
  $('#ro-trend').textContent = { closer: 'getting stronger', farther: 'getting weaker', steady: 'steady', unknown: '-' }[r.trend];
  $('#ro-conn').textContent = simTimer ? 'simulated source' : 'no Bluetooth source';
  $('#ro-time').textContent = lastSampleAt ? timeAgo(lastSampleAt) : '-';
  beeper.setState(r.state);
}
setInterval(tick, 500);
tick();

$('#btn-sound').addEventListener('click', () => {
  if (!beeper.enable()) { toast('This browser cannot play sound.', 'error'); return; }
  $('#btn-sound').textContent = 'Sound enabled';
  $('#btn-sound').disabled = true;
});
$('#opt-mute').addEventListener('change', (e) => beeper.setOptions({ muted: e.target.checked }));
$('#opt-vibrate').addEventListener('change', (e) => beeper.setOptions({ vibrate: e.target.checked }));
$('#opt-volume').addEventListener('input', (e) => beeper.setOptions({ volume: Number(e.target.value) }));
$('#vib-note').textContent = navigator.vibrate ? '' : 'This browser does not support vibration.';

// Defaults from the account settings
api('/api/settings').then(({ settings }) => {
  $('#opt-vibrate').checked = settings.proximity.vibrate;
  $('#opt-volume').value = settings.proximity.volume;
  beeper.setOptions({ beep: settings.proximity.beep, vibrate: settings.proximity.vibrate, volume: settings.proximity.volume });
}).catch(() => {});

// ---------- development simulator (NOT real data) ----------
const simBtn = $('#sim-toggle');
simBtn.addEventListener('click', () => {
  if (simTimer) { clearInterval(simTimer); simTimer = null; estimator.reset(); lastSampleAt = null; simBtn.textContent = 'Start simulator'; return; }
  simBtn.textContent = 'Stop simulator';
  simTimer = setInterval(() => {
    const base = Number($('#sim-rssi').value);
    estimator.addSample(base + (Math.random() * 4 - 2), Date.now());
    lastSampleAt = Date.now();
  }, 1000);
});
$('#sim-rssi').addEventListener('input', (e) => { $('#sim-value').textContent = `${e.target.value} dBm`; });

$('#btn-stop-alert').addEventListener('click', () => {
  beeper.stop();
  if (simTimer) simBtn.click();
  estimator.reset();
  toast('Browser alert stopped. (To stop the phone itself, use "Stop ringing".)');
});

init();
void LABELS;
