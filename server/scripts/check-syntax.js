'use strict';
// Runs `node --check` on every .js file under server/ (skipping node_modules) and
// verifies every third-party require() is declared in package.json.
const fs = require('fs');
const path = require('path');
const { spawnSync, } = require('child_process');
const { builtinModules } = require('module');

const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const declared = new Set(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }));
const builtins = new Set(builtinModules.concat(builtinModules.map((m) => 'node:' + m)));

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

let failures = 0;
for (const file of walk(root)) {
  const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (r.status !== 0) { failures++; console.error('SYNTAX ERROR', path.relative(root, file), '\n' + r.stderr); }
  const src = fs.readFileSync(file, 'utf8');
  for (const m of src.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const name = m[1];
    if (name.startsWith('.') || name.startsWith('node:') || builtins.has(name)) continue;
    const base = name.startsWith('@') ? name.split('/').slice(0, 2).join('/') : name.split('/')[0];
    if (!declared.has(base)) { failures++; console.error('UNDECLARED DEPENDENCY', base, 'in', path.relative(root, file)); }
  }
}
if (failures) { console.error(`\n${failures} problem(s) found.`); process.exit(1); }
console.log('Syntax and dependency declarations OK.');
