import { mountShell } from '../shell.js';
import { register, isSignedIn } from '../api.js';
import { $, setBusy, showFormError, showFieldErrors } from '../ui.js';

mountShell();
if (isSignedIn()) location.replace('dashboard.html');

const form = $('#register-form');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  showFormError(form, '');
  showFieldErrors(form, {});
  const f = form.elements;
  if (f.password.value !== f.confirm.value) { showFormError(form, 'The two passwords do not match.'); return; }
  const body = { name: f.name.value.trim(), username: f.username.value.trim(), password: f.password.value };
  if (f.email.value.trim()) body.email = f.email.value.trim();
  if (f.phone.value.trim()) body.phone = f.phone.value.trim();
  if (!body.email && !body.phone) { showFormError(form, 'Enter an email address or a phone number.'); return; }
  const btn = $('button[type=submit]', form);
  setBusy(btn, true, 'Creating account...');
  try {
    await register(body);
    location.href = 'dashboard.html'; // only reached after the server really created the account
  } catch (err) {
    showFormError(form, err.message);
    if (err.details) showFieldErrors(form, err.details);
    setBusy(btn, false);
  }
});
