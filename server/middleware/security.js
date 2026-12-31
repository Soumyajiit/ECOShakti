/**
 * Security middleware: HTTP security headers, strict CORS, sliding-window rate limiter,
 * and sanitized error responses.
 */

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://accounts.google.com; style-src 'self' 'unsafe-inline' https://accounts.google.com https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: https://lh3.googleusercontent.com; frame-src https://accounts.google.com; connect-src 'self' https://accounts.google.com http://localhost:* http://127.0.0.1:*; frame-ancestors 'none'; base-uri 'self'"
  );
  next();
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isSameOriginRequest(origin, req) {
  const hostHeader = req.headers?.host;
  if (!hostHeader) return false;
  try {
    const parsedOrigin = new URL(origin);
    const forwardedProto = req.headers['x-forwarded-proto'];
    const requestProto = (forwardedProto ? String(forwardedProto).split(',')[0].trim() : req.protocol || 'http').toLowerCase();
    return (
      parsedOrigin.protocol === `${requestProto}:` &&
      parsedOrigin.host.toLowerCase() === hostHeader.toLowerCase()
    );
  } catch {
    return false;
  }
}

function isLoopbackOrigin(origin) {
  try {
    const parsed = new URL(origin);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

function createCorsOptions(allowedOrigins, { allowDevLoopback = false } = {}) {
  const originSet = new Set(allowedOrigins);
  const baseOptions = {
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
    optionsSuccessStatus: 204,
  };

  return function corsOptionsDelegate(req, callback) {
    const origin = req.headers?.origin;
    // Allow non-browser requests without Origin, explicitly allowed origins,
    // same-origin browser requests (browsers attach Origin on POST/PATCH/DELETE),
    // and local loopback ports during non-production development.
    if (
      !origin ||
      originSet.has(origin) ||
      isSameOriginRequest(origin, req) ||
      (allowDevLoopback && isLoopbackOrigin(origin))
    ) {
      return callback(null, { ...baseOptions, origin: true });
    }

    const err = new Error('Origin not allowed by CORS policy');
    err.statusCode = 403;
    return callback(err);
  };
}

function createRateLimiter({ windowMs = 60_000, max = 120, message = 'Too many requests. Please try again later.' } = {}) {
  const hits = new Map();

  // Periodic cleanup of expired entries to prevent unbounded memory growth
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (entry.resetAt <= now) {
        hits.delete(key);
      }
    }
  }, Math.max(windowMs, 30_000));
  if (typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
  }

  return function rateLimit(req, res, next) {
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    let entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({ msg: message });
    }
    return next();
  };
}

function errorHandler(err, req, res, _next) {
  const status = err.statusCode || (err.type === 'entity.too.large' ? 413 : 500);
  if (status >= 500) {
    console.error('[error]', err.message);
  }
  const safeMessage =
    status === 413
      ? 'Request payload too large.'
      : status < 500
      ? err.message
      : 'Internal server error.';
  res.status(status).json({ msg: safeMessage });
}

module.exports = {
  securityHeaders,
  createCorsOptions,
  createRateLimiter,
  errorHandler,
};
