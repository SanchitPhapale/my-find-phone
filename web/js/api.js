// API client: base-URL resolution, token handling, automatic refresh, honest error objects.
import { clearSnapshots } from './offlineCache.js';
const KEY_REFRESH = 'mfp_refresh';
const KEY_BASE = 'mfp_api_base';
const KEY_USER = 'mfp_user';

let accessToken = null;
let refreshing = null;

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'UNKNOWN', details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Where is the API? 1) a value saved on the login page, 2) config.js, 3) same origin (or localhost:4000 when opened from another local port). */
export function apiBase() {
  const saved = safeGet(KEY_BASE);
  if (saved) return saved;
  const cfg = (window.MFP_CONFIG && window.MFP_CONFIG.API_BASE_URL) || '';
  if (cfg) return cfg.replace(/\/+$/, '');
  const { hostname, port } = window.location;
  if ((hostname === 'localhost' || hostname === '127.0.0.1') && port && port !== '4000') return 'http://localhost:4000';
  return '';
}

export function setApiBase(url) {
  if (!url) { try { localStorage.removeItem(KEY_BASE); } catch { /* storage unavailable */ } return; }
  const u = new URL(url); // throws on garbage
  if (!/^https?:$/.test(u.protocol)) throw new Error('URL must start with http:// or https://');
  localStorage.setItem(KEY_BASE, u.origin);
}

function safeGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } }
function safeDel(k) { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } }

async function raw(path, { method = 'GET', body, token, headers = {}, timeoutMs = 70000 } = {}) {
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), timeoutMs);
  // A free Render server may need ~1 minute to wake up: tell the UI if a request is slow.
  const slow = setTimeout(() => window.dispatchEvent(new CustomEvent('mfp:slow', { detail: true })), 6000);
  try {
    const res = await fetch(apiBase() + path, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    let data = null;
    if (res.status !== 204) { try { data = await res.json(); } catch { data = null; } }
    if (!res.ok) {
      const e = (data && data.error) || {};
      throw new ApiError(e.message || `Request failed (${res.status})`, { status: res.status, code: e.code || 'HTTP_' + res.status, details: e.details });
    }
    return data;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(err.name === 'AbortError' ? 'The server took too long to answer.' : 'Cannot reach the server. Check your internet connection and the server address.', { code: 'NETWORK' });
  } finally {
    clearTimeout(timeout);
    clearTimeout(slow);
    window.dispatchEvent(new CustomEvent('mfp:slow', { detail: false }));
  }
}

function storeSession(data) {
  accessToken = data.accessToken;
  safeSet(KEY_REFRESH, data.refreshToken);
  safeSet(KEY_USER, JSON.stringify(data.user));
}

export function clearSession() {
  accessToken = null;
  clearSnapshots(); // saved copies of private data must not outlive the sign-in
  safeDel(KEY_REFRESH);
  safeDel(KEY_USER);
}

/** Request without sign-in (for public endpoints such as the push public key). */
export const publicApi = (path, opts = {}) => raw(path, opts);

export const isSignedIn = () => Boolean(safeGet(KEY_REFRESH));
export function currentUser() { try { return JSON.parse(safeGet(KEY_USER) || 'null'); } catch { return null; } }

async function refresh() {
  if (!refreshing) {
    refreshing = (async () => {
      const token = safeGet(KEY_REFRESH);
      if (!token) throw new ApiError('Not signed in', { status: 401, code: 'UNAUTHENTICATED' });
      try { storeSession(await raw('/api/auth/refresh', { method: 'POST', body: { refreshToken: token } })); }
      catch (e) { if (e.status === 401) clearSession(); throw e; }
    })().finally(() => { refreshing = null; });
  }
  return refreshing;
}

export function goToLogin() {
  const here = location.pathname.split('/').pop() + location.search;
  location.href = 'login.html?next=' + encodeURIComponent(here);
}

/** Authenticated request. Refreshes the access token once if needed; sends the user to login if the session is gone. */
export async function api(path, opts = {}) {
  try {
    if (!accessToken) await refresh();
    try { return await raw(path, { ...opts, token: accessToken }); }
    catch (e) {
      if (e.status === 401 && ['TOKEN_EXPIRED', 'INVALID_TOKEN'].includes(e.code)) { await refresh(); return await raw(path, { ...opts, token: accessToken }); }
      throw e;
    }
  } catch (e) {
    if (e.status === 401) { clearSession(); goToLogin(); }
    throw e;
  }
}

export async function login(identifier, password) { const d = await raw('/api/auth/login', { method: 'POST', body: { identifier, password } }); storeSession(d); return d.user; }
export async function register(body) { const d = await raw('/api/auth/register', { method: 'POST', body }); storeSession(d); return d.user; }

export async function logout() {
  const token = safeGet(KEY_REFRESH);
  try { if (token && accessToken) await raw('/api/auth/logout', { method: 'POST', body: { refreshToken: token }, token: accessToken }); } catch { /* sign out locally anyway */ }
  clearSession();
}

export async function getAccessToken() { if (!accessToken) await refresh(); return accessToken; }

/** Request made BY a registered browser-phone ("This phone"): authenticates with its own device credentials. */
export function deviceRequest(path, creds, opts = {}) {
  return raw(path, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Device ${creds.deviceId}.${creds.deviceSecret}` } });
}
