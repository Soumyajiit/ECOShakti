const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

const JWT_ISSUER = 'ecoshakti-api';
const JWT_AUDIENCE = 'ecoshakti-client';

function signAccessToken(user, config) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role || 'operator',
    },
    config.jwtSecret,
    {
      algorithm: 'HS256',
      expiresIn: config.jwtExpiresIn,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    }
  );
}

function verifyAccessToken(token, config) {
  return jwt.verify(token, config.jwtSecret, {
    algorithms: ['HS256'],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
}

function createAuthMiddleware(config, store) {
  // Single-use short-lived tickets for browser EventSource SSE connections
  const streamTickets = new Map();

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [ticket, record] of streamTickets.entries()) {
      if (record.expiresAt <= now) {
        streamTickets.delete(ticket);
      }
    }
  }, 30_000);
  if (typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
  }

  async function requireAuth(req, res, next) {
    try {
      const authHeader = req.headers.authorization || '';
      if (!authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ msg: 'Authentication required.' });
      }
      const token = authHeader.slice(7).trim();
      const payload = verifyAccessToken(token, config);
      const user = await store.findUserById(payload.sub);
      if (!user) {
        return res.status(401).json({ msg: 'Session is no longer valid.' });
      }
      req.user = user;
      return next();
    } catch {
      return res.status(401).json({ msg: 'Invalid or expired authentication token.' });
    }
  }

  function issueStreamTicket(userId) {
    if (streamTickets.size >= 2000) {
      const oldestKey = streamTickets.keys().next().value;
      if (oldestKey) streamTickets.delete(oldestKey);
    }
    const ticket = crypto.randomBytes(24).toString('hex');
    streamTickets.set(ticket, {
      userId,
      expiresAt: Date.now() + 30_000,
    });
    return ticket;
  }

  async function requireStreamAuth(req, res, next) {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      return requireAuth(req, res, next);
    }

    const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : '';
    const record = streamTickets.get(ticket);
    if (!record || record.expiresAt <= Date.now()) {
      streamTickets.delete(ticket);
      return res.status(401).json({ msg: 'Invalid or expired stream ticket.' });
    }
    streamTickets.delete(ticket);
    const user = await store.findUserById(record.userId);
    if (!user) {
      return res.status(401).json({ msg: 'Session is no longer valid.' });
    }
    req.user = user;
    return next();
  }

  return {
    requireAuth,
    requireStreamAuth,
    issueStreamTicket,
  };
}

module.exports = {
  signAccessToken,
  verifyAccessToken,
  createAuthMiddleware,
};
