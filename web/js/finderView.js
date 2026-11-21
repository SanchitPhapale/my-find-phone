// Draws the circular proximity indicator (SVG) and updates it from a proximity state.
import { LIT_RINGS, BEEP_INTERVAL_MS } from './proximity.js';

const NS = 'http://www.w3.org/2000/svg';
const RADII = [140, 112, 84, 56, 28]; // outermost first

export function createFinderSvg() {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 300 300');
  svg.setAttribute('class', 'finder');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Proximity indicator');
  svg.dataset.state = 'NO_SIGNAL';
  svg.dataset.live = 'false';
  for (const r of RADII) {
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('class', 'ring'); c.setAttribute('cx', '150'); c.setAttribute('cy', '150'); c.setAttribute('r', String(r));
    svg.append(c);
  }
  const ping = document.createElementNS(NS, 'circle');
  ping.setAttribute('class', 'ping'); ping.setAttribute('cx', '150'); ping.setAttribute('cy', '150'); ping.setAttribute('r', '140');
  const core = document.createElementNS(NS, 'circle');
  core.setAttribute('class', 'core'); core.setAttribute('cx', '150'); core.setAttribute('cy', '150'); core.setAttribute('r', '13');
  svg.append(ping, core);
  return svg;
}

export function updateFinder(svg, state, { live = true } = {}) {
  const lit = LIT_RINGS[state] ?? 0;
  svg.querySelectorAll('.ring').forEach((el, i) => el.classList.toggle('lit', i < lit));
  svg.dataset.state = state;
  svg.dataset.live = String(live && state !== 'NO_SIGNAL');
  const interval = BEEP_INTERVAL_MS[state];
  svg.style.setProperty('--pulse', `${Math.max(0.3, (interval === null ? 1600 : interval === 0 ? 400 : interval) / 1000 * 1.2)}s`);
}
