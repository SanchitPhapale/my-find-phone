'use strict';
// Verifies PWA installability requirements that can be checked without a browser:
// manifest fields, icon files + real PNG sizes, service worker handlers, precache list, HTML links.
const fs = require('fs');
const path = require('path');
const web = path.join(__dirname, '..', 'web');
let problems = 0;
const bad = (m) => { problems++; console.error('PROBLEM:', m); };
const ok = (m) => console.log('ok  ', m);

function pngSize(file) {
  const b = fs.readFileSync(file);
  if (b.length < 24 || b.toString('ascii', 1, 4) !== 'PNG') return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

// ----- manifest -----
const m = JSON.parse(fs.readFileSync(path.join(web, 'manifest.webmanifest'), 'utf8'));
for (const k of ['name', 'short_name', 'start_url', 'display', 'background_color', 'theme_color', 'icons', 'scope']) if (!m[k]) bad(`manifest missing "${k}"`);
if (!['standalone', 'fullscreen', 'minimal-ui'].includes(m.display)) bad('manifest display must be standalone/fullscreen/minimal-ui');
const have = new Set();
for (const icon of m.icons || []) {
  const f = path.join(web, icon.src);
  if (!fs.existsSync(f)) { bad(`icon missing: ${icon.src}`); continue; }
  const s = pngSize(f);
  const [w, h] = icon.sizes.split('x').map(Number);
  if (!s || s.w !== w || s.h !== h) bad(`icon ${icon.src} declares ${icon.sizes} but file is ${s ? s.w + 'x' + s.h : 'not a PNG'}`);
  have.add(`${icon.sizes}:${icon.purpose || 'any'}`);
}
for (const need of ['192x192:any', '512x512:any', '512x512:maskable']) if (!have.has(need)) bad(`manifest needs an icon ${need}`);
if (!fs.existsSync(path.join(web, m.start_url))) bad(`start_url target missing: ${m.start_url}`);
for (const sc of m.shortcuts || []) if (!fs.existsSync(path.join(web, sc.url))) bad(`shortcut target missing: ${sc.url}`);
ok('manifest fields and icons');

// ----- service worker -----
const sw = fs.readFileSync(path.join(web, 'sw.js'), 'utf8');
for (const ev of ["'install'", "'activate'", "'fetch'", "'push'", "'notificationclick'"]) if (!sw.includes(`addEventListener(${ev}`)) bad(`sw.js has no ${ev} handler`);
const shellList = sw.match(/const SHELL = \[([\s\S]*?)\];/);
if (!shellList) bad('sw.js SHELL list not found');
else {
  const files = [...shellList[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  for (const f of files) if (!fs.existsSync(path.join(web, f))) bad(`sw.js precaches a missing file: ${f}`);
  const all = [];
  const walk = (d, rel = '') => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) walk(path.join(d, e.name), r); else all.push(r); } };
  walk(web);
  const required = all.filter((f) => /\.(html|css)$/.test(f) || /^js\/.*\.js$/.test(f));
  for (const f of required) if (!files.includes(f)) bad(`sw.js SHELL does not include ${f}`);
  ok(`service worker: ${files.length} files precached, all exist`);
}
if (/['"`]\/api\//.test(sw) === false) bad('sw.js must explicitly skip /api/ (private data must not be cached)');

// ----- pages -----
for (const f of fs.readdirSync(web).filter((x) => x.endsWith('.html') && x !== 'offline.html')) {
  const html = fs.readFileSync(path.join(web, f), 'utf8');
  if (!html.includes('rel="manifest"')) bad(`${f} has no manifest link`);
  if (!html.includes('name="theme-color"')) bad(`${f} has no theme-color`);
  if (!html.includes('name="viewport"')) bad(`${f} has no viewport meta`);
}
ok('every page links the manifest, theme-color and viewport');

if (problems) { console.error(`${problems} PWA problem(s)`); process.exit(1); }
console.log('PWA checks passed (static checks only - installing/notifications must still be tested on a phone over HTTPS).');
