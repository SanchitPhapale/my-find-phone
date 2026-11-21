'use strict';
/**
 * Wiring check that needs NO npm install and NO database.
 * It loads every server module with lightweight stand-ins for express/mongoose/etc., and verifies that
 *  - every require() path and every imported name exists,
 *  - every route handler passed to router.get/post/... is a real function (Express would crash at start-up otherwise),
 *  - app.js builds the middleware chain without errors.
 * It does NOT test behaviour (the integration tests do that, against real MongoDB).
 */
const Module = require('module');
const fs = require('fs');
const path = require('path');

process.env.MONGODB_URI = 'mongodb://localhost/wiring';
process.env.JWT_SECRET = 'wiring-check-secret-wiring-check-secret';
process.env.NODE_ENV = 'development';
process.env.LOG_LEVEL = 'error';

const routes = [];
const bad = [];

const noopMiddleware = () => (req, res, next) => next && next();
function universal(name) {
  const fn = function () { return universal(name + '()'); };
  return new Proxy(fn, { get: (t, p) => (p === 'then' ? undefined : p === Symbol.toPrimitive ? () => name : universal(`${name}.${String(p)}`)), apply: () => universal(name + '()'), construct: () => universal('new ' + name) });
}

function makeRouter(label) {
  const r = (req, res, next) => next && next();
  for (const m of ['get', 'post', 'put', 'patch', 'delete', 'use', 'all']) {
    r[m] = (...args) => {
      args.forEach((a, i) => {
        if (typeof a === 'string' && i === 0) return;
        if (typeof a !== 'function') bad.push(`${label}.${m}(...) received a non-function argument: ${String(a)}`);
      });
      routes.push(`${label} ${m}`);
      return r;
    };
  }
  return r;
}
let routerCount = 0;
const express = () => { const app = makeRouter('app'); app.set = () => app; app.disable = () => app; return app; };
express.Router = () => makeRouter('router#' + ++routerCount);
express.json = noopMiddleware; express.static = noopMiddleware;

class Schema { constructor(def) { this.def = def; this.methods = {}; this.statics = {}; this.indexes = []; } index(...a) { this.indexes.push(a); return this; } virtual() { return { get() {} }; } }
Schema.Types = { ObjectId: 'ObjectId', Mixed: 'Mixed' };
const modelStub = (name) => new Proxy(function () {}, { get: (t, p) => (p === 'modelName' ? name : universal(`${name}.${String(p)}`)) });
const mongoose = { Schema, set() {}, model: (n) => modelStub(n), connection: { on() {}, readyState: 0, name: 'x' }, connect: async () => {}, disconnect: async () => {}, isValidObjectId: () => true };

const stubs = {
  express,
  mongoose,
  helmet: noopMiddleware,
  cors: noopMiddleware,
  'express-rate-limit': noopMiddleware,
  jsonwebtoken: { sign: () => 't', verify: () => ({}) },
  bcryptjs: { hashSync: () => 'h', hash: async () => 'h', compare: async () => true },
  dotenv: { config() {} },
  'socket.io': { Server: class { use() {} on() {} to() { return { emit() {} }; } close(cb) { cb && cb(); } } },
  'web-push': { setVapidDetails() {}, sendNotification: async () => {} },
};

const realLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (Object.prototype.hasOwnProperty.call(stubs, request)) return stubs[request];
  return realLoad.call(this, request, parent, isMain);
};

const src = path.join(__dirname, '..', 'src');
function walk(d, out = []) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p, out) : p.endsWith('.js') && out.push(p); } return out; }

let loaded = 0;
for (const f of walk(src)) {
  try { require(f); loaded++; } catch (e) { bad.push(`${path.relative(src, f)}: ${e.message}`); }
}
try { require('../src/app').createApp(); } catch (e) { bad.push(`createApp(): ${e.stack.split('\n')[1] || ''} ${e.message}`); }

// Imported names that resolve to undefined are the classic typo bug: check the exports used by routes.
const checks = {
  'controllers/authController': ['register', 'login', 'refresh', 'logout', 'listSessions', 'revokeSession'],
  'controllers/userController': ['me', 'updateMe', 'changePassword', 'deleteMe'],
  'controllers/deviceController': ['register', 'list', 'get', 'rename', 'revoke', 'ring', 'stopRing', 'vibrate', 'listCommands', 'getCommand', 'startTracking', 'stopTracking'],
  'controllers/locationController': ['latest', 'history'],
  'controllers/finderController': ['profiles', 'profile', 'postSighting', 'getSighting'],
  'controllers/lostModeController': ['list', 'get', 'activate', 'deactivate'],
  'controllers/historyController': ['all', 'forDevice'],
  'controllers/settingsController': ['get', 'update'],
  'controllers/pushController': ['publicKey', 'status', 'subscribe', 'unsubscribe', 'test'],
  'controllers/deviceLinkController': ['heartbeat', 'poll', 'ack', 'result', 'location'],
};
for (const [mod, names] of Object.entries(checks)) {
  const m = require(path.join(src, mod));
  for (const n of names) if (typeof m[n] !== 'function') bad.push(`${mod} does not export ${n}()`);
}

if (bad.length) { console.error('WIRING PROBLEMS:\n - ' + bad.join('\n - ')); process.exit(1); }
console.log(`Wiring OK: ${loaded} modules load, ${routes.length} route registrations have valid handlers, createApp() builds.`);
