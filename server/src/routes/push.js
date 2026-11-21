'use strict';
const router = require('express').Router();
const c = require('../controllers/pushController');
const { requireUser } = require('../middleware/auth');
const limits = require('../middleware/rateLimit');

router.get('/public-key', c.publicKey);
router.get('/status', requireUser, c.status);
router.post('/subscribe', requireUser, limits.command, c.subscribe);
router.post('/unsubscribe', requireUser, c.unsubscribe);
router.post('/test', requireUser, limits.command, c.test);

module.exports = router;
