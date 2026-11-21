import { mountShell, reportError } from '../shell.js';
import { api } from '../api.js';
import { $, h, clear, timeAgo, statusBadges, confirmDialog, toast, formatDateTime } from '../ui.js';

if (!mountShell({ requireAuth: true })) throw new Error('redirecting');
const list = $('#device-list');

function renameDialog(device) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'text', maxlength: '60', value: device.name, 'aria-label': 'Phone name' });
    const dlg = h('dialog', {}, h('h3', { text: 'Rename phone' }), h('div', { class: 'field' }, input),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-ghost', type: 'button', text: 'Cancel', onclick: () => dlg.close('') }),
        h('button', { class: 'btn btn-primary', type: 'button', text: 'Save', onclick: () => dlg.close(input.value.trim()) })));
    dlg.addEventListener('close', () => { resolve(dlg.returnValue || null); dlg.remove(); });
    document.body.append(dlg); dlg.showModal(); input.select();
  });
}

function row(d) {
  return h('article', { class: 'card' },
    h('div', { class: 'row' }, h('h3', { text: d.name }), ...statusBadges(d)),
    h('dl', { class: 'kv' },
      h('dt', { text: 'Device ID' }), h('dd', { class: 'mono', text: d.id }),
      h('dt', { text: 'Model' }), h('dd', { text: [d.model, d.platform].filter(Boolean).join(' - ') || '-' }),
      h('dt', { text: 'Android / app' }), h('dd', { text: `${d.osVersion || '-'} / ${d.appVersion || '-'}` }),
      h('dt', { text: 'Registered' }), h('dd', { text: formatDateTime(d.registeredAt) }),
      h('dt', { text: 'Last seen' }), h('dd', { text: timeAgo(d.lastSeenAt) }),
      h('dt', { text: 'Bluetooth' }), h('dd', { text: d.ble.supported ? (d.ble.advertiseSupported ? 'available (can advertise)' : 'available (cannot advertise)') : 'not supported' }),
      h('dt', { text: 'Location permission' }), h('dd', { text: d.locationPermission === 'approximate' ? 'approximate only (ask for Precise)' : d.locationPermission }),
      h('dt', { text: 'Location while app closed' }), h('dd', { text: d.backgroundLocation === null ? 'unknown' : d.backgroundLocation ? 'allowed' : 'not allowed' })),
    h('div', { class: 'row' },
      h('a', { class: 'btn btn-primary', href: `find.html?device=${d.id}`, text: 'Find' }),
      h('button', { class: 'btn', type: 'button', text: 'Rename', onclick: async () => {
        const name = await renameDialog(d);
        if (!name || name === d.name) return;
        try { await api(`/api/devices/${d.id}`, { method: 'PATCH', body: { name } }); toast('Phone renamed', 'success'); load(); } catch (e) { reportError(e); }
      } }),
      h('button', { class: 'btn btn-danger', type: 'button', text: 'Remove', onclick: async () => {
        const ok = await confirmDialog({ title: `Remove ${d.name}?`, body: 'The phone will immediately lose its connection to your account and can no longer be found or controlled. You can register it again from the app.', confirmText: 'Remove phone', danger: true });
        if (!ok) return;
        try { await api(`/api/devices/${d.id}`, { method: 'DELETE' }); toast('Phone removed', 'success'); load(); } catch (e) { reportError(e); }
      } })));
}

async function load() {
  clear(list).append(h('div', { class: 'loading', text: 'Loading phones...' }));
  try {
    const { devices } = await api('/api/devices');
    clear(list);
    if (!devices.length) list.append(h('div', { class: 'empty', text: 'No phones registered. Register one from the Android app.' }));
    else list.append(...devices.map(row));
  } catch (e) { clear(list).append(h('div', { class: 'note bad', text: e.message })); }
}
load();
