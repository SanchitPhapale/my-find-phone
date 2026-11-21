import { mountShell } from '../shell.js';
import { canInstall, promptInstall, isStandalone } from '../pwa.js';
import { $ } from '../ui.js';

mountShell();
function refresh() {
  const btn = $('#install-btn'); const st = $('#install-status');
  if (isStandalone()) { st.textContent = 'You are already using the installed app.'; btn.hidden = true; return; }
  btn.hidden = !canInstall();
  st.textContent = canInstall() ? '' : 'The install button appears here when your browser says this site can be installed (Chrome, HTTPS).';
}
window.addEventListener('mfp:installable', refresh);
window.addEventListener('mfp:installed', refresh);
$('#install-btn').addEventListener('click', async () => { await promptInstall(); refresh(); });
refresh();
