import { mountShell, reportError } from '../shell.js';
import { api, clearSession } from '../api.js';
import { $, h, setBusy, toast, confirmDialog, showFormError, showFieldErrors } from '../ui.js';
import { pushStatus, enablePush, disablePush, sendTestPush, canInstall, promptInstall, isStandalone } from '../pwa.js';

if (!mountShell({ requireAuth: true })) throw new Error('redirecting');

async function init() {
  const [{ user }, { settings }] = await Promise.all([api('/api/users/me'), api('/api/settings')]);
  $('#pf-name').value = user.name;
  $('#pf-username').textContent = user.username;
  $('#st-beep').checked = settings.proximity.beep;
  $('#st-vibrate').checked = settings.proximity.vibrate;
  $('#st-volume').value = settings.proximity.volume;
  $('#st-history').checked = settings.locationHistory;
  $('#nt-commands').checked = settings.notifyCommands;
  $('#nt-offline').checked = settings.notifyOffline;
  await refreshPush();
  refreshInstall();
}

$('#profile-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('button[type=submit]', e.currentTarget);
  setBusy(btn, true, 'Saving...');
  try { await api('/api/users/me', { method: 'PATCH', body: { name: $('#pf-name').value.trim() } }); toast('Name saved', 'success'); } catch (err) { reportError(err); }
  setBusy(btn, false);
});

$('#prefs-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('button[type=submit]', e.currentTarget);
  setBusy(btn, true, 'Saving...');
  try {
    await api('/api/settings', { method: 'PUT', body: { beep: $('#st-beep').checked, vibrate: $('#st-vibrate').checked, volume: Number($('#st-volume').value), locationHistory: $('#st-history').checked } });
    toast('Preferences saved', 'success');
  } catch (err) { reportError(err); }
  setBusy(btn, false);
});

$('#password-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  showFormError(form, ''); showFieldErrors(form, {});
  if (form.elements.newPassword.value !== form.elements.confirm.value) { showFormError(form, 'The new passwords do not match.'); return; }
  const btn = $('button[type=submit]', form);
  setBusy(btn, true, 'Changing...');
  try {
    await api('/api/users/me/password', { method: 'POST', body: { currentPassword: form.elements.currentPassword.value, newPassword: form.elements.newPassword.value } });
    clearSession();
    toast('Password changed. Please sign in again.', 'success');
    setTimeout(() => { location.href = 'login.html'; }, 1200);
  } catch (err) { showFormError(form, err.message); if (err.details) showFieldErrors(form, err.details); setBusy(btn, false); }
});

$('#delete-btn').addEventListener('click', async () => {
  const pw = $('#delete-password').value;
  if (!pw) { toast('Enter your password to delete the account.', 'error'); return; }
  const ok = await confirmDialog({ title: 'Delete your account?', body: 'This permanently deletes your account, registered phones, location history and activity log. It cannot be undone.', confirmText: 'Delete everything', danger: true });
  if (!ok) return;
  try { await api('/api/users/me', { method: 'DELETE', body: { password: pw } }); clearSession(); location.href = 'index.html'; } catch (err) { reportError(err); }
});

init().catch(reportError);
void h;

// ---------------- notifications + install ----------------
async function refreshPush() {
  const s = await pushStatus();
  const box = $('#push-status');
  let text; let cls = 'note';
  if (!s.supported) { text = 'This browser cannot show notifications here. They need HTTPS (or localhost) and a browser with Web Push (Chrome/Edge/Firefox on Android or desktop).'; cls = 'note warn'; }
  else if (!s.serverEnabled) { text = 'The server has no notification keys yet, so notifications cannot be sent. See docs/pwa.md ("npm run vapid").'; cls = 'note warn'; }
  else if (s.permission === 'denied') { text = 'Notifications are blocked for this site. Allow them in your browser/Android site settings, then reload.'; cls = 'note warn'; }
  else if (s.subscribedHere) text = 'Notifications are ON for this device.';
  else text = 'Notifications are off on this device.';
  box.className = cls; box.textContent = text;
  $('#push-enable').hidden = !s.supported || !s.serverEnabled || s.subscribedHere;
  $('#push-disable').hidden = !s.subscribedHere;
  $('#push-test').hidden = !s.subscribedHere;
}

$('#push-enable').addEventListener('click', async (e) => {
  setBusy(e.currentTarget, true, 'Turning on...');
  try { await enablePush(); toast('Notifications turned on', 'success'); } catch (err) { reportError(err); }
  setBusy($('#push-enable'), false);
  refreshPush();
});
$('#push-disable').addEventListener('click', async () => { try { await disablePush(); toast('Notifications turned off on this device'); } catch (err) { reportError(err); } refreshPush(); });
$('#push-test').addEventListener('click', async () => {
  try { const r = await sendTestPush(); toast(r.note, r.sent ? 'success' : 'error', 7000); } catch (err) { reportError(err); }
});
$('#nt-save').addEventListener('click', async () => {
  try { await api('/api/settings', { method: 'PUT', body: { notifyCommands: $('#nt-commands').checked, notifyOffline: $('#nt-offline').checked } }); toast('Notification choices saved', 'success'); } catch (err) { reportError(err); }
});

function refreshInstall() {
  const btn = $('#install-btn');
  const st = $('#install-status');
  if (isStandalone()) { st.textContent = 'You are using the installed app.'; btn.hidden = true; return; }
  btn.hidden = !canInstall();
  st.textContent = canInstall() ? 'You can install this website as an app on this device.' : 'To install: open this site in Chrome on Android, tap the browser menu (⋮) and choose "Install app" or "Add to Home screen". (Needs HTTPS.)';
}
window.addEventListener('mfp:installable', refreshInstall);
window.addEventListener('mfp:installed', refreshInstall);
$('#install-btn').addEventListener('click', async () => { await promptInstall(); refreshInstall(); });
