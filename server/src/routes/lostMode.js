'use strict';
const router = require('express').Router();
const c = require('../controllers/lostModeController');
const { requireUser } = require('../middleware/auth');
const limits = require('../middleware/rateLimit');

router.use(requireUser);
router.get('/', c.list);
router.get('/:deviceId', c.get);
router.post('/:deviceId', limits.command, c.activate);
router.delete('/:deviceId', limits.command, c.deactivate);

module.exports = router;
