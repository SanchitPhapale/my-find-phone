// Shared page chrome: header, navigation, auth guard, slow-server banner.
import { h, $, toast } from './ui.js';
import { isSignedIn, logout, goToLogin, currentUser } from './api.js';
import { registerServiceWorker, canInstall, promptInstall, isStandalone } from './pwa.js';

registerServiceWorker();

const NAV = [
  ['dashboard', 'Dashboard'], ['devices', 'Devices'], ['find', 'Find'], ['radar', 'Radar'], ['location', 'Location'],
  ['lost-mode', 'Lost Mode'], ['history', 'History'], ['thisphone', 'This phone'], ['settings', 'Settings'], ['security', 'Security'], ['help', 'Help'],
];

export function mountShell({ requireAuth = false } = {}) {
  const page = document.body.dataset.page || '';
  if (requireAuth && !isSignedIn()) { goToLogin(); return false; }

  const signedIn = isSignedIn();
  const nav = h('nav', { class: 'nav', 'aria-label': 'Main' },
    signedIn
      ? NAV.map(([id, label]) => h('a', { href: `${id}.html`, text: label, ...(page === id ? { 'aria-current': 'page' } : {}) }))
      : [h('a', { href: 'index.html', text: 'Home' }), h('a', { href: 'help.html', text: 'Help' }), h('a', { href: 'login.html', text: 'Sign in' }), h('a', { href: 'register.html', text: 'Create account' })]);

  const right = signedIn
    ? h('button', { class: 'btn btn-ghost', type: 'button', title: currentUser() ? `Signed in as ${currentUser().username}` : '', text: 'Sign out', onclick: async () => { await logout(); location.href = 'login.html'; } })
    : null;

  const installBtn = h('button', { class: 'btn btn-ghost', type: 'button', hidden: true, text: 'Install app', onclick: async () => { await promptInstall(); installBtn.hidden = !canInstall(); } });
  const refreshInstall = () => { installBtn.hidden = !canInstall() || isStandalone(); };
  window.addEventListener('mfp:installable', refreshInstall);
  window.addEventListener('mfp:installed', refreshInstall);

  const header = h('header', { class: 'topbar' },
    h('div', { class: 'topbar-inner' }, h('a', { class: 'brand', href: signedIn ? 'dashboard.html' : 'index.html' }, h('img', { src: 'assets/logo.svg', alt: '' }), h('span', { text: 'MY FIND PHONE' })), nav, installBtn, right));
  const banner = h('div', { class: 'banner', role: 'status', hidden: true, text: 'The server is waking up (free hosting can take about a minute). Please wait...' });
  const offline = h('div', { class: 'banner offline', role: 'status', hidden: navigator.onLine, text: 'You are offline. Saved information may be shown (marked as saved); commands, live location and Lost Mode need internet.' });
  window.addEventListener('online', () => { offline.hidden = true; });
  window.addEventListener('offline', () => { offline.hidden = false; });
  const shell = $('#shell');
  shell.append(h('a', { class: 'skip', href: '#main', text: 'Skip to content' }), header, offline, banner);
  window.addEventListener('mfp:slow', (e) => { banner.hidden = !e.detail; });
  return true;
}

export function reportError(err, fallback = 'Something went wrong') {
  toast(err && err.message ? err.message : fallback, 'error', 6000);
}
