'use strict';

const dns = require('node:dns');
dns.setServers(['1.1.1.1', '1.0.0.1']);

const http = require('http');
const logger = require('./src/utils/logger');

let config;
try {
  config = require('./src/config');
} catch (e) {
  console.error('\n' + e.message + '\n\nFix server/.env (copy server/.env.example to server/.env) and start again.\n');
  process.exit(1);
}

const db = require('./src/config/db');
const sockets = require('./src/sockets');
const commands = require('./src/services/commandService');
const push = require('./src/services/pushService');
const { createApp } = require('./src/app');

async function main() {
  if (config.jwtSecretIsEphemeral) logger.warn('jwt.ephemeral_secret', { note: 'JWT_SECRET not set: using a random one. Logins reset on every restart. Set JWT_SECRET in .env.' });

  try {
    await db.connect(config.mongoUri);
  } catch (e) {
    logger.error('mongodb.connect_failed', { message: e.message });
    console.error('\nCould not connect to MongoDB. Check MONGODB_URI, the database user/password and Atlas "Network Access".\n');
    process.exit(1);
  }

  push.init();
  const server = http.createServer(createApp());
  sockets.init(server);
  server.listen(config.port, () => logger.info('server.listening', { port: config.port, env: config.nodeEnv, serveWeb: config.serveWeb }));

  const sweep = setInterval(() => commands.expireStale().catch((e) => logger.warn('command.sweep_failed', { message: e.message })), 15000);
  sweep.unref();
  const offlineWatch = setInterval(() => push.checkOffline().catch((e) => logger.warn('push.offline_check_failed', { message: e.message })), 30000);
  offlineWatch.unref();

  const shutdown = async (signal) => {
    logger.info('server.shutdown', { signal });
    clearInterval(sweep);
    server.close();
    await sockets.close();
    await db.disconnect();
    process.exit(0);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

process.on('unhandledRejection', (r) => logger.error('unhandled_rejection', { message: String(r && r.message ? r.message : r) }));
main();
