// Proximity audio/vibration feedback for the BROWSER. Browsers only allow sound after a user gesture
// (call enable() from a click) and many phones/browsers (e.g. iOS Safari) do not support vibration.
// The real "make the lost phone loud" feature lives in the Android app.
import { BEEP_INTERVAL_MS } from './proximity.js';

export function createBeeper() {
  let ctx = null;
  let timer = null;
  let osc = null;
  let gain = null;
  let state = 'NO_SIGNAL';
  const opts = { beep: true, vibrate: true, volume: 0.6, muted: false };

  const supported = () => Boolean(window.AudioContext || window.webkitAudioContext);

  function enable() {
    if (!supported()) return false;
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; ctx = new AC(); }
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  }

  function tone(ms) {
    if (!ctx || opts.muted || !opts.beep) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 880;
    g.gain.value = Math.max(0, Math.min(1, opts.volume)) * 0.4;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + ms / 1000);
  }

  function buzz(ms) { if (opts.vibrate && !opts.muted && navigator.vibrate) navigator.vibrate(ms); }

  function stopContinuous() { if (osc) { try { osc.stop(); } catch { /* already stopped */ } osc = null; gain = null; } }

  function schedule() {
    clearTimeout(timer);
    stopContinuous();
    const interval = BEEP_INTERVAL_MS[state];
    if (interval === null || opts.muted || !ctx) return;
    if (interval === 0) { // FOUND: continuous tone
      if (opts.beep) {
        osc = ctx.createOscillator(); gain = ctx.createGain();
        osc.frequency.value = 1100; gain.gain.value = Math.max(0, Math.min(1, opts.volume)) * 0.4;
        osc.connect(gain).connect(ctx.destination); osc.start();
      }
      buzz(400);
      timer = setTimeout(schedule, 450);
      return;
    }
    tone(Math.min(90, interval / 2));
    buzz(40);
    timer = setTimeout(schedule, interval);
  }

  return {
    enable,
    supported,
    setState(next) { if (next !== state) { state = next; schedule(); } },
    setOptions(o) { Object.assign(opts, o); schedule(); },
    stop() { clearTimeout(timer); stopContinuous(); state = 'NO_SIGNAL'; if (navigator.vibrate) navigator.vibrate(0); },
    get enabled() { return Boolean(ctx); },
  };
}
