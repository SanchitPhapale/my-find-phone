// Loud alarm for a phone that runs only the website (PWA). Honest limits: the browser can only play at the volume the
// phone is set to, cannot override silent/Do-Not-Disturb, and may only start sound AFTER the user tapped "Enable ringing".
export function createAlarm({ AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext, vibrate = (p) => (globalThis.navigator && globalThis.navigator.vibrate ? globalThis.navigator.vibrate(p) : false), timers = { setInterval, clearInterval, setTimeout, clearTimeout } } = {}) {
  let ctx = null; let osc = null; let gain = null; let sirenTimer = null; let stopTimer = null; let vibTimer = null;

  const supported = () => Boolean(AudioContextClass);

  /** Must be called from a tap/click. Returns the audio state ('running' = sound is allowed). */
  async function unlock() {
    if (!AudioContextClass) return 'unsupported';
    if (!ctx) ctx = new AudioContextClass();
    try { if (ctx.state !== 'running') await ctx.resume(); } catch { /* stays suspended */ }
    return ctx.state;
  }

  const isReady = () => Boolean(ctx) && ctx.state === 'running';

  /** Returns null when the alarm is really sounding, or a short reason why it is not (reported to the server as "failed"). */
  function start(seconds = 30) {
    if (!AudioContextClass) return 'this browser cannot play sound';
    if (!isReady()) return 'sound is blocked: open "This phone" on this phone and tap "Enable ringing" once';
    stop();
    osc = ctx.createOscillator(); gain = ctx.createGain();
    osc.type = 'square'; osc.frequency.value = 880; gain.gain.value = 1;
    osc.connect(gain); gain.connect(ctx.destination); osc.start();
    let high = true;
    sirenTimer = timers.setInterval(() => { high = !high; if (osc) osc.frequency.value = high ? 880 : 660; }, 400);
    vibTimer = timers.setInterval(() => vibrate([500, 200]), 700);
    stopTimer = timers.setTimeout(stop, Math.min(Math.max(seconds, 1), 120) * 1000);
    return null;
  }

  function stop() {
    if (sirenTimer) timers.clearInterval(sirenTimer);
    if (vibTimer) timers.clearInterval(vibTimer);
    if (stopTimer) timers.clearTimeout(stopTimer);
    sirenTimer = vibTimer = stopTimer = null;
    if (osc) { try { osc.stop(); } catch { /* already stopped */ } osc = null; }
    vibrate(0);
  }

  const isRinging = () => osc !== null;
  return { supported, unlock, isReady, start, stop, isRinging };
}
