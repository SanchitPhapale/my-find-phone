'use strict';
const router = require('express').Router();
const c = require('../controllers/deviceController');
const loc = require('../controllers/locationController');
const lost = require('../controllers/lostModeController');
const hist = require('../controllers/historyController');
const { requireUser } = require('../middleware/auth');
const limits = require('../middleware/rateLimit');

router.use(requireUser);
router.post('/register', limits.auth, c.register);
router.get('/', c.list);
router.get('/:id', c.get);
router.patch('/:id', c.rename);
router.delete('/:id', c.revoke);

router.post('/:id/ring', limits.command, c.ring);
router.post('/:id/stop-ring', limits.command, c.stopRing);
router.post('/:id/vibrate', limits.command, c.vibrate);
router.post('/:id/tracking', limits.command, c.startTracking);
router.delete('/:id/tracking', limits.command, c.stopTracking);
router.get('/:id/commands', c.listCommands);
router.get('/:id/commands/:commandId', c.getCommand);

// Convenience aliases (same handlers as /api/location, /api/lost-mode, /api/history)
router.get('/:id/location', (req, res, next) => { req.params.deviceId = req.params.id; loc.latest(req, res, next); });
router.get('/:id/history', hist.forDevice);
router.post('/:id/lost-mode', (req, res, next) => { req.params.deviceId = req.params.id; lost.activate(req, res, next); });

module.exports = router;
