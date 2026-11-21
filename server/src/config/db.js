'use strict';
const mongoose = require('mongoose');
const logger = require('../utils/logger');

mongoose.set('strictQuery', true);

async function connect(uri) {
  mongoose.connection.on('error', (err) => logger.error('mongodb.error', { message: err.message }));
  mongoose.connection.on('disconnected', () => logger.warn('mongodb.disconnected'));
  mongoose.connection.on('reconnected', () => logger.info('mongodb.reconnected'));
  // Fail fast (10 s) with a clear message instead of hanging forever.
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, maxPoolSize: 10 });
  logger.info('mongodb.connected', { db: mongoose.connection.name });
}

const isConnected = () => mongoose.connection.readyState === 1;
const disconnect = () => mongoose.disconnect();

module.exports = { connect, isConnected, disconnect };
