// Remembers the last successful answers so the app can show "last known" information when the phone/laptop is offline.
// Saved in this browser only, and wiped on sign-out. Nothing here is ever presented as live data.
const PREFIX = 'mfp_snap_';

export function saveSnapshot(key, data) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), data })); } catch { /* storage full or blocked */ }
}

export function loadSnapshot(key) {
  try { return JSON.parse(localStorage.getItem(PREFIX + key) || 'null'); } catch { return null; }
}

export function clearSnapshots() {
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(PREFIX)) keys.push(k); }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch { /* ignore */ }
}
