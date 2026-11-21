'use strict';
const router = require('express').Router();
const c = require('../controllers/locationController');
const { requireUser } = require('../middleware/auth');

router.use(requireUser);
router.get('/:deviceId', c.latest);
router.get('/:deviceId/history', c.history);

module.exports = router;
