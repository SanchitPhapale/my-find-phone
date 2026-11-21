'use strict';
const router = require('express').Router();
const c = require('../controllers/authController');
const { requireUser } = require('../middleware/auth');
const limits = require('../middleware/rateLimit');

router.post('/register', limits.auth, c.register);
router.post('/login', limits.auth, c.login);
router.post('/refresh', limits.auth, c.refresh);
router.post('/logout', requireUser, c.logout);
router.get('/sessions', requireUser, c.listSessions);
router.delete('/sessions/:id', requireUser, c.revokeSession);

module.exports = router;
