const crypto = require('node:crypto');
const path = require('node:path');

let ephemeralSecret = null;

function loadConfig(overrides = {}) {
  const nodeEnv = overrides.NODE_ENV || process.env.NODE_ENV || 'development';
  const port = Number(overrides.PORT || process.env.PORT || 5000);
  let jwtSecret = overrides.JWT_SECRET ?? process.env.JWT_SECRET ?? '';

  if (!jwtSecret || jwtSecret.length < 32) {
    if (nodeEnv === 'production') {
      throw new Error('JWT_SECRET must be set to at least 32 characters in production.');
    }
    if (!ephemeralSecret) {
      ephemeralSecret = crypto.randomBytes(48).toString('hex');
      console.warn('[config] JWT_SECRET missing or < 32 chars; using an ephemeral development secret.');
    }
    jwtSecret = ephemeralSecret;
  }

  const rawOrigins =
    overrides.CORS_ORIGINS ??
    process.env.CORS_ORIGINS ??
    'http://localhost:3000,http://127.0.0.1:3000,http://localhost:5000,http://127.0.0.1:5000,https://eco-shakti.netlify.app';
  const corsOrigins = rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    nodeEnv,
    port: Number.isFinite(port) && port > 0 ? port : 5000,
    jwtSecret,
    jwtExpiresIn: overrides.JWT_EXPIRES_IN || process.env.JWT_EXPIRES_IN || '4h',
    corsOrigins,
    mongoUri: (overrides.MONGO_URI ?? process.env.MONGO_URI ?? '').trim(),
    sqlitePath: overrides.SQLITE_PATH || process.env.SQLITE_PATH || path.join(__dirname, '..', 'data', 'ecoshakti.db'),
    seedDemoUser: (overrides.SEED_DEMO_USER ?? process.env.SEED_DEMO_USER ?? 'true').toLowerCase() !== 'false',
    googleClientId: (overrides.GOOGLE_CLIENT_ID ?? process.env.GOOGLE_CLIENT_ID ?? '').trim(),
    indiaSolarEnabled:
      (overrides.INDIA_SOLAR_ENABLED ?? process.env.INDIA_SOLAR_ENABLED ?? 'true').toLowerCase() !== 'false',
    indiaSiteName: overrides.INDIA_SITE_NAME || process.env.INDIA_SITE_NAME || 'Bhadla Solar Park, Rajasthan',
    indiaSiteLat: Number(overrides.INDIA_SITE_LAT || process.env.INDIA_SITE_LAT || 27.5397),
    indiaSiteLon: Number(overrides.INDIA_SITE_LON || process.env.INDIA_SITE_LON || 71.9153),
    indiaCacheTtlMs: Number(overrides.INDIA_CACHE_TTL_MS || process.env.INDIA_CACHE_TTL_MS || 300000),
  };
}

module.exports = { loadConfig };
