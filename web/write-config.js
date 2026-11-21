// Static-host build step:  node write-config.js
// Reads API_BASE_URL from the environment and writes config.js. No dependencies.
const fs = require('fs');
const path = require('path');

const base = (process.env.API_BASE_URL || '').trim().replace(/\/+$/, '');
if (base) {
  let u;
  try { u = new URL(base); } catch { console.error('API_BASE_URL is not a valid URL:', base); process.exit(1); }
  if (!/^https?:$/.test(u.protocol)) { console.error('API_BASE_URL must start with http:// or https://'); process.exit(1); }
}
const out = `window.MFP_CONFIG = { API_BASE_URL: ${JSON.stringify(base)} };\n`;
fs.writeFileSync(path.join(__dirname, 'config.js'), out);
console.log('Wrote config.js with API_BASE_URL =', base || '(same origin)');
