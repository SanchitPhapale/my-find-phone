'use strict';
const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const config = require('./config');
const db = require('./config/db');
const { corsMiddleware } = require('./middleware/cors');
const requestLogger = require('./middleware/requestLogger');
const { notFoundHandler, errorHandler } = require('./middleware/error');
const { sanitizeMiddleware } = require('./utils/sanitize');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https://tile.openstreetmap.org'], // map tiles
          workerSrc: ["'self'"], // service worker (PWA)
          manifestSrc: ["'self'"],
          connectSrc: ["'self'", ...config.clientUrls],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          upgradeInsecureRequests: config.isProd ? [] : null,
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' }, // API is called from the separately hosted website
      crossOriginEmbedderPolicy: false,
    })
  );
  app.use(corsMiddleware);
  app.use(requestLogger);

  // Health check for Render. 200 only when the database is reachable. Exposes no secrets.
  app.get('/health', (_req, res) => {
    const dbUp = db.isConnected();
    res.status(dbUp ? 200 : 503).json({
      status: dbUp ? 'ok' : 'degraded',
      service: 'my-find-phone-api',
      version: config.version,
      database: dbUp ? 'connected' : 'disconnected',
      uptimeSeconds: Math.round(process.uptime()),
      time: new Date().toISOString(),
    });
  });

  app.use('/api', express.json({ limit: '20kb' }), sanitizeMiddleware, require('./routes'));
  app.use('/api', notFoundHandler);

  if (config.serveWeb && fs.existsSync(config.webDir)) {
    app.use(express.static(config.webDir, {
      extensions: ['html'],
      maxAge: config.isProd ? '5m' : 0,
      setHeaders: (res, file) => {
        const name = path.basename(file);
        if (name === 'sw.js' || name === 'config.js') res.setHeader('Cache-Control', 'no-cache'); // the service worker and API address must never be stale
        if (name === 'sw.js') res.setHeader('Service-Worker-Allowed', '/');
        if (name === 'manifest.webmanifest') res.type('application/manifest+json');
      },
    }));
    app.get('/', (_req, res) => res.sendFile(path.join(config.webDir, 'index.html')));
  }
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
