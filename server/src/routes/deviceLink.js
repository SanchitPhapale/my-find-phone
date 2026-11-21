'use strict';
const router = require('express').Router();
const c = require('../controllers/deviceLinkController');
const { requireDevice } = require('../middleware/auth');
const limits = require('../middleware/rateLimit');

router.use(limits.deviceLink, requireDevice);
router.post('/heartbeat', c.heartbeat);
router.get('/commands/poll', c.poll);
router.post('/commands/:commandId/ack', c.ack);
router.post('/commands/:commandId/result', c.result);
router.post('/location', c.location);

module.exports = router;
