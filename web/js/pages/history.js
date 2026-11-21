import { mountShell, reportError } from '../shell.js';
import { api } from '../api.js';
import { $, h, clear, formatDateTime } from '../ui.js';

if (!mountShell({ requireAuth: true })) throw new Error('redirecting');
let names = new Map();
let nextBefore = null;
const body = $('#rows');

async function init() {
  const { devices } = await api('/api/devices');
  names = new Map(devices.map((d) => [d.id, d.name]));
  const sel = $('#filter');
  devices.forEach((d) => sel.append(h('option', { value: d.id, text: d.name })));
  sel.addEventListener('change', () => { nextBefore = null; clear(body); load(); });
  $('#more').addEventListener('click', load);
  await load();
}

async function load() {
  const params = new URLSearchParams({ limit: '50' });
  if ($('#filter').value) params.set('deviceId', $('#filter').value);
  if (nextBefore) params.set('before', nextBefore);
  try {
    const r = await api(`/api/history?${params}`);
    r.events.forEach((ev) => body.append(h('tr', {}, h('td', { text: formatDateTime(ev.at) }), h('td', { class: 'mono', text: ev.type }), h('td', { text: ev.message || '' }), h('td', { text: ev.deviceId ? names.get(ev.deviceId) || 'removed phone' : 'account' }))));
    nextBefore = r.nextBefore;
    $('#more').hidden = !nextBefore;
    $('#empty').hidden = body.children.length > 0;
  } catch (e) { reportError(e); }
}

init().catch(reportError);
