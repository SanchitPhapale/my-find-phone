'use strict';
const router = require('express').Router();
const c = require('../controllers/userController');
const { requireUser } = require('../middleware/auth');
const limits = require('../middleware/rateLimit');

router.use(requireUser);
router.get('/me', c.me);
router.patch('/me', c.updateMe);
router.post('/me/password', limits.auth, c.changePassword);
router.delete('/me', limits.auth, c.deleteMe);

module.exports = router;
