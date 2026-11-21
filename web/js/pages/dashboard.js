import { mountShell, reportError } from '../shell.js';
import { api, currentUser } from '../api.js';
import { $, h, clear, timeAgo, statusBadges } from '../ui.js';
import { connectRealtime } from '../realtime.js';
import { saveSnapshot, loadSnapshot } from '../offlineCache.js';
import { timeAgo as ago } from '../ui.js';

if (!mountShell({ requireAuth: true })) throw new Error('redirecting');

const list = $('#device-list');
const summary = $('#summary');
let devices = [];

function card(d) {
  const loc = d.lastLocation;
  return h('article', { class: 'card', 'data-id': d.id },
    h('div', { class: 'row' }, h('h3', { text: d.name }), ...statusBadges(d)),
    h('dl', { class: 'kv' },
      h('dt', { text: 'Last seen' }), h('dd', { text: d.lastSeenAt ? timeAgo(d.lastSeenAt) : 'never contacted the server' }),
      h('dt', { text: 'Battery' }), h('dd', { text: d.battery ? `${d.battery.level}%${d.battery.charging ? ' (charging)' : ''} - ${timeAgo(d.battery.at)}` : 'not reported' }),
      h('dt', { text: 'Last known location' }), h('dd', { text: loc ? `${timeAgo(loc.recordedAt)}${loc.accuracyM != null ? `, accuracy ±${Math.round(loc.accuracyM)} m` : ''}` : 'none reported yet' }),
      h('dt', { text: 'Bluetooth finding' }), h('dd', { text: !d.ble.supported ? 'not supported on this phone' : d.ble.advertising ? 'phone is advertising' : d.ble.advertiseSupported ? 'supported, not turned on' : 'cannot advertise on this phone' }),
      h('dt', { text: 'Lost Mode' }), h('dd', { text: d.lost ? 'ON' : 'off' })),
    h('div', { class: 'row', style: null }, h('a', { class: 'btn btn-primary', href: `find.html?device=${d.id}`, text: 'Find phone' }), h('a', { class: 'btn', href: `radar.html?device=${d.id}`, text: 'Radar' }), h('a', { class: 'btn', href: `location.html?device=${d.id}`, text: 'Location' })));
}

function render() {
  clear(list);
  summary.textContent = devices.length
    ? `${currentUser()?.name || 'Your account'} - ${devices.length} phone${devices.length === 1 ? '' : 's'}, ${devices.filter((d) => d.online).length} online`
    : currentUser()?.name || '';
  if (!devices.length) {
    list.append(h('div', { class: 'empty' }, h('h3', { text: 'No phones registered yet' }), h('p', { text: 'Install the My Find Phone Android app on the phone you want to protect, sign in with this account, and register the phone. It will appear here.' }), h('div', { class: 'row' }, h('a', { class: 'btn btn-primary', href: 'thisphone.html', text: 'Use this phone' }), h('a', { class: 'btn', href: 'help.html#workflow', text: 'How it works' }))));
    return;
  }
  list.append(...devices.map(card));
}

async function load() {
  try {
    devices = (await api('/api/devices')).devices;
    saveSnapshot('devices', devices);
    render();
  } catch (e) {
    const snap = e.code === 'NETWORK' ? loadSnapshot('devices') : null;
    if (snap) { // offline: show the saved copy, clearly labelled, with "online" status removed (it is not known)
      devices = snap.data.map((d) => ({ ...d, online: false }));
      render();
      list.prepend(h('div', { class: 'note warn', text: `Offline - showing information saved ${ago(snap.at)}. Online/offline status is unknown.` }));
    } else if (!devices.length) clear(list).append(h('div', { class: 'note bad', text: e.message }));
    else reportError(e);
  }
}

await load();
setInterval(load, 20000);
connectRealtime({ 'device:heartbeat': (d) => { const i = devices.findIndex((x) => x.id === d.id); if (i >= 0) { devices[i] = { ...devices[i], ...d }; render(); } }, 'device:status': load });
