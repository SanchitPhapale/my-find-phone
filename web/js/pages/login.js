import { mountShell } from '../shell.js';
import { login, apiBase, setApiBase, isSignedIn } from '../api.js';
import { $, setBusy, showFormError, showFieldErrors, toast } from '../ui.js';

mountShell();
if (isSignedIn()) location.replace('dashboard.html');

const form = $('#login-form');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('button[type=submit]', form);
  showFormError(form, '');
  showFieldErrors(form, {});
  setBusy(btn, true, 'Signing in...');
  try {
    await login(form.elements.identifier.value.trim(), form.elements.password.value);
    const next = new URLSearchParams(location.search).get('next') || '';
    location.href = /^[a-z-]+\.html(\?[\w=&%-]*)?$/.test(next) ? next : 'dashboard.html'; // only same-site page names (no open redirect)
  } catch (err) {
    showFormError(form, err.message);
    if (err.details) showFieldErrors(form, err.details);
    setBusy(btn, false);
  }
});

// Server address override (useful when the website and API are hosted separately)
const server = $('#server-url');
server.value = apiBase();
$('#save-server').addEventListener('click', () => {
  try { setApiBase(server.value.trim().replace(/\/+$/, '')); toast(server.value.trim() ? 'Server address saved in this browser.' : 'Server address reset.', 'success'); }
  catch (err) { toast(err.message || 'That is not a valid URL', 'error'); }
});
