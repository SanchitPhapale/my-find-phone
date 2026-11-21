// This browser as a registered device: pairing, saved credentials, and device-authenticated requests.
import { api, deviceRequest } from './api.js';

const KEY = 'mfp_this_phone';
const INSTALL = 'mfp_install_id';

export function loadCredentials() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } }
function save(c) { localStorage.setItem(KEY, JSON.stringify(c)); }
export function forgetCredentials() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

function installId() {
  let id = localStorage.getItem(INSTALL);
  if (!id) { id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`); localStorage.setItem(INSTALL, id); }
  return id;
}

/** Pairing: needs the owner to be signed in. The server returns the device secret ONCE; only its hash is stored there. */
export async function registerThisBrowser({ name, osVersion, model }) {
  const r = await api('/api/devices/register', { method: 'POST', body: { platform: 'pwa', installId: installId(), name, model, osVersion, appVersion: 'pwa-1' } });
  const creds = { deviceId: r.credentials.deviceId, deviceSecret: r.credentials.deviceSecret, name: r.device.name, registeredAt: new Date().toISOString() };
  save(creds);
  return { creds, device: r.device };
}

export function makeDeviceApi(creds) {
  return (method, path, body) => deviceRequest(path, creds, { method, body });
}
