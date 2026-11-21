import { mountShell, reportError } from '../shell.js';
import { api } from '../api.js';
import { $, h, clear, timeAgo, statusBadges, confirmDialog, toast, getSelectedDeviceId, deviceSelect, formatDateTime } from '../ui.js';

if (!mountShell({ requireAuth: true })) throw new Error('redirecting');
let devices = [];
let deviceId = null;

async function init() {
  devices = (await api('/api/devices')).devices;
  if (!devices.length) { clear($('#panel')).append(h('div', { class: 'empty', text: 'No phones registered yet.' })); return; }
  deviceId = getSelectedDeviceId(devices);
  $('#device-slot').append(deviceSelect(devices, deviceId, (id) => { deviceId = id; render(); }));
  render();
}

function render() {
  const d = devices.find((x) => x.id === deviceId);
  const lm = d.lostMode || { active: false };
  const panel = clear($('#panel'));
  panel.append(h('div', { class: 'row' }, h('strong', { text: d.name }), ...statusBadges(d), h('span', { class: 'muted', text: `last seen ${timeAgo(d.lastSeenAt)}` })));

  if (lm.active) {
    panel.append(
      h('div', { class: 'note bad' }, h('strong', { text: 'Lost Mode is ON' }), h('p', { text: `Since ${formatDateTime(lm.activatedAt)}. Message shown on the phone: "${lm.message || '(none)'}"${lm.contactPhone ? `, contact: ${lm.contactPhone}` : ''}` })),
      h('div', { class: 'row' },
        h('a', { class: 'btn btn-primary', href: `find.html?device=${d.id}`, text: 'Ring / find' }),
        h('a', { class: 'btn', href: `location.html?device=${d.id}`, text: 'Last known location' }),
        h('button', { class: 'btn', type: 'button', text: 'Turn Lost Mode off', onclick: deactivate })));
  } else {
    const form = h('form', { id: 'lost-form', novalidate: true },
      h('div', { class: 'field' }, h('label', { for: 'lm-message', text: 'Message for whoever finds the phone' }), h('textarea', { id: 'lm-message', name: 'message', maxlength: '200', rows: '3', placeholder: 'This phone is lost. Please call me.' })),
      h('div', { class: 'field' }, h('label', { for: 'lm-phone', text: 'Contact phone number' }), h('input', { id: 'lm-phone', name: 'contactPhone', type: 'tel', maxlength: '20', autocomplete: 'tel' })),
      h('button', { class: 'btn btn-danger btn-big', type: 'submit', text: 'ACTIVATE LOST MODE' }));
    form.addEventListener('submit', activate);
    panel.append(form);
  }
}

async function activate(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const d = devices.find((x) => x.id === deviceId);
  const ok = await confirmDialog({ title: `Activate Lost Mode for ${d.name}?`, body: 'The phone will show your message and contact number, and report its location more often. This takes effect only when the phone next contacts the server - it cannot reach a phone that is switched off or offline.', confirmText: 'Activate Lost Mode', danger: true });
  if (!ok) return;
  try {
    const r = await api(`/api/lost-mode/${deviceId}`, { method: 'POST', body: { confirm: true, message: form.elements.message.value.trim(), contactPhone: form.elements.contactPhone.value.trim() } });
    d.lost = true; d.lostMode = r.lostMode;
    toast('Lost Mode saved on the server. ' + r.note, 'success', 7000);
    render();
  } catch (err) { reportError(err); }
}

async function deactivate() {
  const d = devices.find((x) => x.id === deviceId);
  if (!(await confirmDialog({ title: 'Turn Lost Mode off?', body: `${d.name} will stop showing your message and return to normal reporting.`, confirmText: 'Turn off' }))) return;
  try { const r = await api(`/api/lost-mode/${deviceId}`, { method: 'DELETE' }); d.lost = false; d.lostMode = r.lostMode; toast('Lost Mode turned off', 'success'); render(); } catch (err) { reportError(err); }
}

init().catch(reportError);
