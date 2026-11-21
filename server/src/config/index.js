'use strict';
// Loads server/.env (if present) and exports the validated process configuration.
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const { buildConfig } = require('./env');

module.exports = buildConfig(process.env);
