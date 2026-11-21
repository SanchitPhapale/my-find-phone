// Draws the radar from a model built by geo.js (buildRadarModel). Only REAL data reaches this file:
// the green dots are the phone's recorded positions, the bright marker is its latest report. The sweeping line is decoration.
import { formatDistance } from './geo.js';

const NS = 'http://www.w3.org/2000/svg';
const R = 100; // outer ring radius in the 220x220 viewBox
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.append(e);
  return e;
};

export function createRadarView(container) {
  const svg = el('svg', { viewBox: '-110 -110 220 220', class: 'radar-svg' });
  const defs = el('defs', {}, svg);
  const bg = el('radialGradient', { id: 'rdBg' }, defs);
  el('stop', { offset: '0%', 'stop-color': '#06261a' }, bg); el('stop', { offset: '100%', 'stop-color': '#020b08' }, bg);
  const sw = el('linearGradient', { id: 'rdSweep', x1: '0', y1: '0', x2: '1', y2: '0' }, defs);
  el('stop', { offset: '0%', 'stop-color': '#34f5a3', 'stop-opacity': '0.45' }, sw); el('stop', { offset: '100%', 'stop-color': '#34f5a3', 'stop-opacity': '0' }, sw);

  el('circle', { cx: 0, cy: 0, r: R + 6, class: 'rd-frame' }, svg);
  el('circle', { cx: 0, cy: 0, r: R, fill: 'url(#rdBg)', class: 'rd-disc' }, svg);
  const ringEls = [0.25, 0.5, 0.75, 1].map((f) => ({ f, circle: el('circle', { cx: 0, cy: 0, r: R * f, class: 'rd-ring' }, svg), label: el('text', { x: 2, y: -R * f + 7, class: 'rd-ring-label' }, svg) }));
  el('line', { x1: -R, y1: 0, x2: R, y2: 0, class: 'rd-cross' }, svg); el('line', { x1: 0, y1: -R, x2: 0, y2: R, class: 'rd-cross' }, svg);
  for (const [t, x, y] of [['N', 0, -R - 1], ['E', R + 3, 3], ['S', 0, R + 8], ['W', -R - 3, 3]]) { const c = el('text', { x, y, class: 'rd-cardinal' }, svg); c.textContent = t; }
  const sweep = el('g', { class: 'radar-sweep' }, svg);
  el('path', { d: `M0 0 L ${R} 0 A ${R} ${R} 0 0 0 ${R * Math.cos(-0.7)} ${R * Math.sin(-0.7)} Z`, fill: 'url(#rdSweep)' }, sweep);
  el('line', { x1: 0, y1: 0, x2: R, y2: 0, class: 'rd-sweep-line' }, sweep);

  const dotsG = el('g', { class: 'rd-dots' }, svg);
  const youG = el('g', { class: 'rd-you' }, svg);
  const youAcc = el('circle', { r: 0, class: 'rd-acc rd-acc-you' }, youG); el('circle', { r: 3.2, class: 'rd-you-core' }, youG);
  const youLabel = el('text', { x: 6, y: 12, class: 'rd-label rd-label-you' }, youG); youLabel.textContent = 'YOU';
  const bleHalo = el('circle', { r: 0, class: 'rd-ble' }, svg);
  const targetG = el('g', { class: 'rd-target' }, svg);
  const tAcc = el('circle', { r: 0, class: 'rd-acc' }, targetG);
  el('circle', { r: 9, class: 'rd-target-pulse' }, targetG); el('circle', { r: 4.2, class: 'rd-target-core' }, targetG);
  const tLabel = el('text', { x: 8, y: -8, class: 'rd-label rd-label-target' }, targetG); tLabel.textContent = 'TARGET';
  const empty = el('text', { x: 0, y: 0, class: 'rd-empty', 'text-anchor': 'middle' }, svg);
  container.replaceChildren(svg);

  const pos = (u) => ({ x: u.x * R, y: -u.y * R }); // north is up
  const move = (g, p) => { g.style.transform = `translate(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px)`; }; // CSS transition makes live updates glide

  return {
    update(model) {
      if (model.empty) { svg.classList.add('is-empty'); empty.textContent = 'NO POSITION YET'; return; }
      svg.classList.remove('is-empty'); empty.textContent = '';
      ringEls.forEach((r, i) => { r.label.textContent = formatDistance(model.rings[i].metres); });
      // dots: reuse elements so they do not flicker on every update
      while (dotsG.childNodes.length > model.dots.length) dotsG.lastChild.remove();
      while (dotsG.childNodes.length < model.dots.length) el('circle', { r: 1.8, class: 'rd-dot' }, dotsG);
      model.dots.forEach((d, i) => { const c = dotsG.childNodes[i]; const p = pos(d); c.setAttribute('cx', p.x.toFixed(2)); c.setAttribute('cy', p.y.toFixed(2)); c.setAttribute('opacity', String(Math.max(0.18, 1 - d.ageS / 1800).toFixed(2))); });
      const tp = pos(model.target);
      move(targetG, tp);
      tAcc.setAttribute('r', model.target.accuracyR != null ? String((model.target.accuracyR * R).toFixed(2)) : '0');
      targetG.classList.toggle('is-stale', !model.target.fresh);
      tLabel.textContent = model.target.fresh ? 'TARGET' : 'TARGET (last known)';
      youG.classList.toggle('is-hidden', !model.you);
      youAcc.setAttribute('r', model.you && model.you.accuracyR != null ? String((model.you.accuracyR * R).toFixed(2)) : '0');
      // Bluetooth halo: drawn around the target ONLY when a finder phone really reported a fresh detection
      bleHalo.setAttribute('r', model.ble ? '16' : '0');
      move(bleHalo, tp);
      bleHalo.setAttribute('class', `rd-ble ${model.ble ? 'is-on' : ''}`);
    },
  };
}
