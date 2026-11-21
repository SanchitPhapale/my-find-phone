'use strict';
const router = require('express').Router();
const limits = require('../middleware/rateLimit');

router.use(limits.api);
router.use('/auth', require('./auth'));
router.use('/users', require('./users'));
router.use('/devices', require('./devices'));
router.use('/location', require('./location'));
router.use('/finder', require('./finder'));
router.use('/lost-mode', require('./lostMode'));
router.use('/history', require('./history'));
router.use('/settings', require('./settings'));
router.use('/push', require('./push'));
router.use('/device-link', require('./deviceLink'));

module.exports = router;
