// Small map without any library: OpenStreetMap raster tiles + marker + accuracy circle + trail.
// Tiles are free for light, personal use (https://operations.osmfoundation.org/policies/tiles/); keep the attribution.
const TILE = 256;
const NS = 'http://www.w3.org/2000/svg';
const TILE_URL = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;

function project(lat, lng, z) {
  const n = 2 ** z;
  const x = ((lng + 180) / 360) * n;
  const rad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  return { x: x * TILE, y: y * TILE };
}

/** Pixel position of a coordinate on the world map at a zoom level (Web Mercator, 256 px tiles). Exported for tests. */
export const projectPoint = project;

export function createMap(container, { zoom = 16 } = {}) {
  container.classList.add('map-view');
  const tiles = document.createElement('div');
  tiles.className = 'map-tiles';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'map-trail');
  const poly = document.createElementNS(NS, 'polyline');
  svg.append(poly);
  const acc = document.createElement('div'); acc.className = 'map-accuracy';
  const marker = document.createElement('div'); marker.className = 'map-marker';
  const attrib = document.createElement('a');
  attrib.className = 'map-attrib'; attrib.href = 'https://www.openstreetmap.org/copyright'; attrib.target = '_blank'; attrib.rel = 'noopener noreferrer';
  attrib.textContent = '© OpenStreetMap contributors';
  const controls = document.createElement('div'); controls.className = 'map-controls';
  const mk = (label, aria, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.setAttribute('aria-label', aria); b.addEventListener('click', fn); return b; };
  controls.append(mk('+', 'Zoom in', () => setZoom(zoom + 1)), mk('−', 'Zoom out', () => setZoom(zoom - 1)));
  container.replaceChildren(tiles, svg, acc, marker, controls, attrib);

  let center = null; let accuracyM = null; let trail = []; let z = zoom;
  const cache = new Map();

  function setZoom(next) { z = Math.max(3, Math.min(18, next)); render(); }

  function render() {
    if (!center) return;
    const w = container.clientWidth || 600;
    const h = container.clientHeight || 340;
    const c = project(center.lat, center.lng, z);
    const n = 2 ** z;
    const x0 = Math.floor((c.x - w / 2) / TILE); const x1 = Math.floor((c.x + w / 2) / TILE);
    const y0 = Math.max(0, Math.floor((c.y - h / 2) / TILE)); const y1 = Math.min(n - 1, Math.floor((c.y + h / 2) / TILE));
    const wanted = new Set();
    for (let tx = x0; tx <= x1; tx++) for (let ty = y0; ty <= y1; ty++) {
      const key = `${z}/${((tx % n) + n) % n}/${ty}/${tx}`;
      wanted.add(key);
      let img = cache.get(key);
      if (!img) {
        img = document.createElement('img'); img.alt = ''; img.draggable = false; img.width = TILE; img.height = TILE;
        img.src = TILE_URL(z, ((tx % n) + n) % n, ty);
        tiles.append(img); cache.set(key, img);
      }
      img.style.left = `${Math.round(tx * TILE - (c.x - w / 2))}px`;
      img.style.top = `${Math.round(ty * TILE - (c.y - h / 2))}px`;
    }
    for (const [key, img] of cache) if (!wanted.has(key)) { img.remove(); cache.delete(key); }

    marker.style.left = `${w / 2}px`; marker.style.top = `${h / 2}px`;
    const metersPerPx = (156543.03392 * Math.cos((center.lat * Math.PI) / 180)) / 2 ** z;
    const r = accuracyM ? Math.min(Math.max(accuracyM / metersPerPx, 0), Math.max(w, h)) : 0;
    acc.hidden = r < 6;
    acc.style.width = acc.style.height = `${Math.round(r * 2)}px`;
    acc.style.left = `${w / 2}px`; acc.style.top = `${h / 2}px`;

    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    poly.setAttribute('points', trail.map((p) => { const q = project(p.lat, p.lng, z); return `${(q.x - (c.x - w / 2)).toFixed(1)},${(q.y - (c.y - h / 2)).toFixed(1)}`; }).join(' '));
  }

  window.addEventListener('resize', render);
  return {
    /** Move the map to a position. `trailPoints` = recent positions (oldest first) drawn as a line. */
    setPosition(lat, lng, accuracy = null, trailPoints = []) { center = { lat, lng }; accuracyM = accuracy; trail = trailPoints; render(); },
    clear() { center = null; container.hidden = true; },
    show() { container.hidden = false; render(); },
  };
}
