'use strict';
// In-process "wake-up" registry for long-polling phones: a waiting poll is released as soon as a command is queued.
// (Single server instance only. To scale out, replace with Redis pub/sub - see docs/architecture.md.)
const waiters = new Map();

function waitForWake(deviceId, ms) {
  const id = String(deviceId);
  const previous = waiters.get(id);
  if (previous) previous.release('replaced'); // one poller per device

  let timer;
  let release;
  const promise = new Promise((resolve) => {
    release = (why) => { clearTimeout(timer); if (waiters.get(id) === entry) waiters.delete(id); resolve(why); };
    timer = setTimeout(() => release('timeout'), ms);
  });
  const entry = { release };
  waiters.set(id, entry);
  return { promise, cancel: () => release('cancelled') };
}

const notify = (deviceId) => { const w = waiters.get(String(deviceId)); if (w) w.release('wake'); };

module.exports = { waitForWake, notify };
