'use strict';
/**
 * Socket.IO is used for the WEBSITE only (live status/command updates for the signed-in owner).
 * Android phones receive commands through authenticated long-polling (see deviceLinkController.poll).
 * If sockets are not initialised (unit tests) every emit is a harmless no-op.
 */
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const config = require('../config');
const DeviceSession = require('../models/DeviceSession');
const { isOriginAllowed } = require('../middleware/cors');
const logger = require('../utils/logger');

let io = null;

function init(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: (origin, cb) => cb(null, isOriginAllowed(origin, null)), methods: ['GET', 'POST'] },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth && socket.handshake.auth.token;
      const p = jwt.verify(String(token || ''), config.jwtSecret, { algorithms: ['HS256'], issuer: 'my-find-phone' });
      if (p.typ !== 'access' || !(await DeviceSession.exists({ _id: p.sid, user: p.sub, revokedAt: null }))) throw new Error('revoked');
      socket.data.userId = String(p.sub);
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.userId}`); // a user only ever joins their OWN room
    logger.debug('socket.connected');
  });
  return io;
}

const emitToUser = (userId, event, payload) => { if (io) io.to(`user:${String(userId)}`).emit(event, payload); };
const close = () => new Promise((resolve) => (io ? io.close(resolve) : resolve()));

module.exports = { init, emitToUser, close };
