import { mountShell, reportError } from '../shell.js';
import { api, clearSession } from '../api.js';
import { $, h, clear, formatDateTime, confirmDialog, toast } from '../ui.js';

if (!mountShell({ requireAuth: true })) throw new Error('redirecting');
const box = $('#sessions');

async function load() {
  try {
    const { sessions } = await api('/api/auth/sessions');
    clear(box).append(h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Signed in', 'Client', ''].map((t) => h('th', { text: t })))),
      h('tbody', {}, sessions.map((s) => h('tr', {}, h('td', { text: formatDateTime(s.createdAt) }), h('td', { text: s.client || 'unknown' }),
        h('td', {}, s.current ? h('span', { class: 'badge online', text: 'This browser' }) : h('button', { class: 'btn btn-danger', type: 'button', text: 'Sign out', onclick: async () => {
          if (!(await confirmDialog({ title: 'Sign out this session?', body: 'That browser or phone will need to sign in again.', confirmText: 'Sign out', danger: true }))) return;
          try { await api(`/api/auth/sessions/${s.id}`, { method: 'DELETE' }); toast('Session signed out', 'success'); load(); } catch (e) { reportError(e); }
        } }))))))));
  } catch (e) { clear(box).append(h('div', { class: 'note bad', text: e.message })); }
}
load();
void clearSession;
