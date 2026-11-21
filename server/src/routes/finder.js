'use strict';
const router = require('express').Router();
const c = require('../controllers/finderController');
const { requireUser } = require('../middleware/auth');
const limits = require('../middleware/rateLimit');

router.use(requireUser);
router.get('/profiles', c.profiles);
router.get('/:deviceId/profile', c.profile);
router.post('/:deviceId/sightings', limits.sighting, c.postSighting);
router.get('/:deviceId/sighting', c.getSighting);

module.exports = router;
