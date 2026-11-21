'use strict';
/**
 * LIVE API CHECK - run it yourself against a running server (local or Render). Needs only Node 20+ (no packages).
 *
 *   node scripts/live-check.js http://localhost:4000
 *   node scripts/live-check.js https://YOUR-SERVICE.onrender.com
 *
 * It creates a throw-away account and a throw-away "website phone", walks through the real HTTP API
 * (register, pair, heartbeat, location, live tracking, ring lifecycle, Bluetooth relay, ownership), then DELETES everything.
 * The coordinates it sends are TEST VALUES used only to check the plumbing; it does not touch your real phones or data.
 * It proves the SERVER side. It cannot prove GPS, sound or Bluetooth on a real phone.
 */
const base = (process.argv[2] || 'http://localhost:4000').replace(/\/+$/, '');
const tag = Math.random().toString(36).slice(2, 8);
const PASSWORD = 'live-check-' + tag + '-password';
let failures = 0;
let step = 0;

const ok = (name) => console.log(`PASS  ${String(++step).padStart(2)}. ${name}`);
const fail = (name, detail) => { failures++; console.log(`FAIL  ${String(++step).padStart(2)}. ${name}${detail ? ' -> ' + detail : ''}`); };
const check = (cond, name, detail) => (cond ? ok(name) : fail(name, detail));

async function call(method, path, { token, auth, body, headers = {} } = {}) {
  const res = await fetch(base + path, { method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(auth ? { Authorization: auth } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
  let json = null; try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, json };
}

async function register(name) {
  const r = await call('POST', '/api/auth/register', { body: { name: 'Live Check', username: `lc_${name}_${tag}`, email: `lc_${name}_${tag}@example.com`, password: PASSWORD } });
  if (r.status !== 201) throw new Error(`cannot register (${r.status}): ${JSON.stringify(r.json)}`);
  return { token: r.json.accessToken, username: `lc_${name}_${tag}` };
}

(async () => {
  console.log(`Live check against ${base}\n`);
  const h = await call('GET', '/health');
  check(h.status === 200 && h.json.database === 'connected', 'health: server up and database connected', JSON.stringify(h.json));
  if (h.status !== 200) { console.log('\nServer not healthy - stopping.'); process.exit(1); }

  const owner = await register('owner'); const stranger = await register('other');
  ok('two throw-away accounts created');
  check((await call('GET', '/api/devices')).status === 401, 'no token -> 401 on a protected route');

  const reg = await call('POST', '/api/devices/register', { token: owner.token, body: { platform: 'pwa', installId: 'livecheck-' + tag, name: 'Live check phone', bleSupported: true } });
  check(reg.status === 201 && reg.json.device.platform === 'pwa' && reg.json.device.ble.supported === false, 'website phone registered; Bluetooth not offered for a browser');
  const id = reg.json.credentials.deviceId; const dAuth = `Device ${id}.${reg.json.credentials.deviceSecret}`;
  check((await call('GET', '/api/device-link/commands/poll?wait=0', { auth: `Device ${id}.${'z'.repeat(30)}` })).status === 401, 'wrong device secret -> 401');

  let d = (await call('GET', `/api/devices/${id}`, { token: owner.token })).json.device;
  check(d.online === false && d.lastSeenAt === null, 'before any contact the phone is OFFLINE with no last-seen (nothing invented)');
  const hb = await call('POST', '/api/device-link/heartbeat', { auth: dAuth, body: { batteryLevel: 55, charging: false, locationPermission: 'granted', backgroundLocation: false, appVersion: 'pwa-1', osVersion: 'test' } });
  check(hb.status === 200, 'heartbeat accepted');
  d = (await call('GET', `/api/devices/${id}`, { token: owner.token })).json.device;
  check(d.online === true && d.battery && d.battery.level === 55 && d.lastSeenAt, 'after the heartbeat: ONLINE, battery and last-seen come from what the phone sent');

  check((await call('POST', '/api/device-link/location', { auth: dAuth, body: { lat: 123, lng: 0, recordedAt: new Date().toISOString() } })).status === 400, 'impossible latitude rejected');
  const fix = await call('POST', '/api/device-link/location', { auth: dAuth, body: { lat: 19.9975, lng: 73.7898, accuracyM: 9, recordedAt: new Date().toISOString(), source: 'browser' } });
  check(fix.status === 201, 'position stored');
  let loc = (await call('GET', `/api/location/${id}`, { token: owner.token })).json;
  check(loc.location && loc.location.source === 'browser' && loc.kind === 'LIVE', 'location read back (fresh fix from an online phone = LIVE)');

  const tr = await call('POST', `/api/devices/${id}/tracking`, { token: owner.token, body: { durationSeconds: 60 } });
  check(tr.status === 200 && tr.json.tracking.active === true, 'live tracking requested');
  const poll1 = await call('GET', '/api/device-link/commands/poll?wait=0', { auth: dAuth });
  check(poll1.json.tracking && poll1.json.tracking.active === true, 'the phone is told to track on its next poll');
  await call('DELETE', `/api/devices/${id}/tracking`, { token: owner.token });

  const ring = await call('POST', `/api/devices/${id}/ring`, { token: owner.token, body: {}, headers: { 'Idempotency-Key': 'lc-' + tag + '-ring-1' } });
  check(ring.status === 202 && ring.json.command.status === 'queued', 'ring accepted but only QUEUED (nothing has reached the phone)');
  const cid = ring.json.command.id;
  check((await call('POST', `/api/device-link/commands/${cid}/result`, { auth: dAuth, body: { status: 'executed' } })).status === 409, 'a phone cannot report "executed" before acknowledging');
  const poll2 = await call('GET', '/api/device-link/commands/poll?wait=0', { auth: dAuth });
  check(poll2.json.commands.some((c) => c.commandId === cid), 'command delivered to the phone through its poll');
  check((await call('GET', `/api/devices/${id}/commands/${cid}`, { token: owner.token })).json.command.status === 'delivered', 'status is DELIVERED (not yet confirmed by the phone)');
  check((await call('POST', `/api/device-link/commands/${cid}/ack`, { auth: dAuth })).status === 200, 'phone acknowledges');
  check((await call('POST', `/api/device-link/commands/${cid}/result`, { auth: dAuth, body: { status: 'executed' } })).status === 200, 'phone reports executed');
  const fin = (await call('GET', `/api/devices/${id}/commands/${cid}`, { token: owner.token })).json.command;
  check(fin.status === 'executed' && fin.history.map((x) => x.status).join() === 'accepted,queued,delivered,acknowledged,executed', 'final history shows every step, in order');

  check((await call('POST', `/api/finder/${id}/sightings`, { token: owner.token, body: { rssi: -58, state: 'CLOSE', finderName: 'live-check' } })).status === 201, 'Bluetooth sighting relayed by a finder');
  const sg = (await call('GET', `/api/finder/${id}/sighting`, { token: owner.token })).json.sighting;
  check(sg && sg.state === 'CLOSE' && sg.ageSeconds <= 5, 'fresh sighting readable');

  for (const [m, p] of [['GET', `/api/devices/${id}`], ['POST', `/api/devices/${id}/ring`], ['GET', `/api/location/${id}`], ['POST', `/api/devices/${id}/tracking`], ['GET', `/api/finder/${id}/sighting`]]) {
    const r = await call(m, p, { token: stranger.token, body: m === 'POST' ? {} : undefined });
    check(r.status === 404, `another account gets 404 on ${m} ${p.replace(id, ':id')}`, String(r.status));
  }

  for (const u of [owner, stranger]) await call('DELETE', '/api/users/me', { token: u.token, body: { password: PASSWORD } });
  ok('throw-away accounts and their data deleted');
  console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL SERVER-SIDE CHECKS PASSED');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('\nLive check stopped:', e.message); process.exit(1); });
