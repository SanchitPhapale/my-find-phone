'use strict';
// Checks the website: every local href/src/import exists, no inline styles/handlers (CSP), no secrets in web files.
const fs = require('fs');
const path = require('path');
const web = path.join(__dirname, '..', 'web');
let problems = 0;
const bad = (m) => { problems++; console.error('PROBLEM:', m); };

function walk(d, out = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    e.isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
}
const files = walk(web);
const exists = (from, ref) => {
  const clean = ref.split('#')[0].split('?')[0];
  if (!clean) return true;
  return fs.existsSync(path.resolve(path.dirname(from), clean));
};
const external = (r) => /^(https?:|mailto:|tel:|data:|#|\/socket\.io)/.test(r);

for (const f of files.filter((x) => x.endsWith('.html'))) {
  const html = fs.readFileSync(f, 'utf8');
  for (const m of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) if (!external(m[1]) && !exists(f, m[1])) bad(`${path.relative(web, f)} -> missing ${m[1]}`);
  if (/\sstyle="/.test(html)) bad(`${path.relative(web, f)} has an inline style (blocked by CSP)`);
  if (/\son[a-z]+="/.test(html)) bad(`${path.relative(web, f)} has an inline event handler (blocked by CSP)`);
  if (/<script(?![^>]*\bsrc=)/.test(html)) bad(`${path.relative(web, f)} has an inline script (blocked by CSP)`);
}
for (const f of files.filter((x) => x.endsWith('.js') && x.includes(`${path.sep}js${path.sep}`))) {
  const js = fs.readFileSync(f, 'utf8');
  for (const m of js.matchAll(/from '(\.[^']+)'/g)) if (!exists(f, m[1])) bad(`${path.relative(web, f)} imports missing ${m[1]}`);
  if (/innerHTML\s*=/.test(js)) bad(`${path.relative(web, f)} uses innerHTML`);
}
for (const f of files) {
  if (!/\.(html|js|css)$/.test(f)) continue;
  const t = fs.readFileSync(f, 'utf8');
  if (/mongodb(\+srv)?:\/\/[^\s'"]*:[^\s'"]*@/.test(t) || /JWT_SECRET\s*[:=]\s*['"][^'"]{8,}/.test(t)) bad(`possible secret in ${path.relative(web, f)}`);
}
const pages = files.filter((x) => x.endsWith('.html')).length;
if (problems) { console.error(`${problems} problem(s)`); process.exit(1); }
console.log(`Website OK: ${pages} pages, links/assets/imports resolve, no inline styles/scripts, no secrets.`);
