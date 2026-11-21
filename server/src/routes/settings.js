'use strict';
const router = require('express').Router();
const c = require('../controllers/settingsController');
const { requireUser } = require('../middleware/auth');

router.use(requireUser);
router.get('/', c.get);
router.put('/', c.update);

module.exports = router;
