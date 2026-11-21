// Optional live updates through Socket.IO. Pages work without it (they also poll), so any failure here is silent.
import { apiBase, getAccessToken } from './api.js';

export async function connectRealtime(handlers) {
  try {
    await loadClient();
    if (!window.io) return null;
    const socket = window.io(apiBase() || undefined, {
      auth: (cb) => getAccessToken().then((token) => cb({ token })).catch(() => cb({})),
      reconnectionDelayMax: 15000,
    });
    for (const [event, fn] of Object.entries(handlers)) socket.on(event, fn);
    return socket;
  } catch { return null; }
}

function loadClient() {
  if (window.io) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `${apiBase()}/socket.io/socket.io.js`;
    s.onload = resolve;
    s.onerror = reject;
    document.head.append(s);
  });
}
