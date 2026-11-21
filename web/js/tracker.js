// Core logic of "This phone" (a phone that runs only the website). Pure and dependency-injected so it can be tested.
const MAX_FIX_AGE_MS = 120000;
const MAX_ACCURACY_M = 2000;

/** Should this browser position be sent to the server now? Same spirit as the Android LocationPolicy. */
export function shouldSendFix({ fixTimestampMs, accuracyM, nowMs, lastSentMs, trackingActive }) {
  const age = nowMs - fixTimestampMs;
  if (age < -60000 || age > MAX_FIX_AGE_MS) return false; // stale, or this phone's clock is wrong
  if (accuracyM != null && accuracyM > MAX_ACCURACY_M) return false;
  return nowMs - lastSentMs >= (trackingActive ? 8000 : 60000); // every ~10 s while the owner is tracking, otherwise once a minute
}

/** GeolocationPosition -> request body. `source` is "browser": a web page cannot know whether a fix came from GPS or Wi-Fi. */
export function fixToPayload(pos) {
  const c = pos.coords;
  const body = { lat: c.latitude, lng: c.longitude, recordedAt: new Date(pos.timestamp).toISOString(), source: 'browser' };
  if (Number.isFinite(c.accuracy)) body.accuracyM = c.accuracy;
  return body;
}

export function describeBrowser(ua = '') {
  const android = /Android (\d+(\.\d+)?)/.exec(ua);
  const chrome = /(Chrome|CriOS|Firefox|EdgA?)\/(\d+)/.exec(ua);
  return { osVersion: android ? `Android ${android[1]}` : (/iPhone|iPad/.test(ua) ? 'iOS' : 'unknown OS'), model: chrome ? `${chrome[1]} ${chrome[2]} (website)` : 'Browser (website)' };
}

/**
 * Execute one command exactly like the Android app does: acknowledge FIRST, execute, then report the TRUE result.
 * "executed" is only reported when the alarm/vibration really started. Returns what happened (for the on-screen log).
 */
export async function handleCommand(cmd, d) {
  const id = cmd.commandId;
  if (d.hasHandled(id)) return { id, outcome: 'skipped-duplicate' };
  if (new Date(cmd.expiresAt).getTime() < d.now()) return { id, outcome: 'skipped-expired' };
  try { await d.api('POST', `/api/device-link/commands/${id}/ack`); }
  catch (e) { if (e.status === 409) d.markHandled(id); return { id, outcome: 'ack-failed', error: e.message }; } // not acknowledged => not executed
  d.markHandled(id);

  let failure = null;
  if (cmd.type === 'ring') failure = d.alarm.start((cmd.params && cmd.params.durationSeconds) || 30);
  else if (cmd.type === 'stop_ring') d.alarm.stop();
  else if (cmd.type === 'vibrate') { if (!d.vibrate(1500)) failure = 'this browser cannot vibrate (common on iPhone and desktop)'; }
  else failure = 'unsupported command';

  const body = failure ? { status: 'failed', reason: failure } : { status: 'executed' };
  try { await d.api('POST', `/api/device-link/commands/${id}/result`, body); } catch (e) { return { id, type: cmd.type, outcome: 'result-not-sent', status: body.status, error: e.message }; }
  return { id, type: cmd.type, outcome: body.status, reason: failure };
}

/** One long-poll round: fetch commands + tracking state, handle every command. */
export async function pollOnce(d, onState) {
  const res = await d.api('GET', '/api/device-link/commands/poll?wait=25');
  onState({ tracking: res.tracking, lostMode: res.lostMode });
  const results = [];
  for (const c of res.commands || []) results.push(await handleCommand(c, d));
  return results;
}

export function buildHeartbeat({ battery, locationPermission, userAgent, appVersion = 'pwa-1' }) {
  const b = describeBrowser(userAgent);
  const body = { bleSupported: false, bleAdvertiseSupported: false, bleAdvertising: false, locationPermission, backgroundLocation: false, appVersion, osVersion: b.osVersion };
  if (battery && Number.isFinite(battery.level)) { body.batteryLevel = Math.round(battery.level * 100); body.charging = Boolean(battery.charging); } // only when the browser really reports it
  return body;
}
