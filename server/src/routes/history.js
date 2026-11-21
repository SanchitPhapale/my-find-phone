'use strict';
const router = require('express').Router();
const c = require('../controllers/historyController');
const { requireUser } = require('../middleware/auth');

router.use(requireUser);
router.get('/', c.all);

module.exports = router;
