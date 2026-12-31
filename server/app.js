const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');

const { loadConfig } = require('./config/env');
const { createStore } = require('./db');
const { securityHeaders, createCorsOptions, createRateLimiter, errorHandler } = require('./middleware/security');
const { createAuthMiddleware } = require('./middleware/auth');
const { createAuthController, seedUserAppliancesIfEmpty } = require('./controllers/authController');
const { SimulatorManager } = require('./services/simulator');
const { IndiaSolarService } = require('./services/indiaSolarService');

const createAuthRoutes = require('./routes/auth');
const createApplianceRoutes = require('./routes/appliances');
const createAlertRoutes = require('./routes/alerts');
const createTelemetryRoutes = require('./routes/telemetry');
const createAnalyticsRoutes = require('./routes/analytics');

async function seedDemoAccountIfEnabled(store, config) {
  if (!config.seedDemoUser) return null;
  const demoEmail = 'demo@ecoshakti.local';
  let demoUser = await store.findUserByEmail(demoEmail);
  if (!demoUser) {
    const passwordHash = await bcrypt.hash('EcoDemo2026!', 12);
    demoUser = await store.createUser({
      name: 'Demo Operator',
      email: demoEmail,
      passwordHash,
      role: 'operator',
    });
  }
  await seedUserAppliancesIfEmpty(store, demoUser.id);
  return demoUser;
}

async function createApp(overrides = {}) {
  const config = loadConfig(overrides);
  const store = overrides.store || (await createStore(config));
  const demoUser = await seedDemoAccountIfEnabled(store, config);

  const indiaSolarService =
    overrides.indiaSolarService !== undefined
      ? overrides.indiaSolarService
      : config.indiaSolarEnabled && config.nodeEnv !== 'test'
      ? new IndiaSolarService({
          enabled: config.indiaSolarEnabled,
          site: {
            name: config.indiaSiteName,
            latitude: config.indiaSiteLat,
            longitude: config.indiaSiteLon,
            timezone: 'Asia/Kolkata',
          },
          cacheTtlMs: config.indiaCacheTtlMs,
        })
      : null;

  if (indiaSolarService) {
    await indiaSolarService.getLiveSnapshot().catch(() => null);
  }

  const simulatorManager =
    overrides.simulatorManager ||
    new SimulatorManager({
      store,
      tickIntervalMs: overrides.tickIntervalMs || 2000,
      indiaSolarService,
    });

  if (demoUser) {
    await simulatorManager.getSimulator(demoUser.id);
  }

  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY === 'true' || process.env.RENDER === 'true') {
    app.set('trust proxy', 1);
  }
  app.use(securityHeaders);
  app.use(cors(createCorsOptions(config.corsOrigins, { allowDevLoopback: config.nodeEnv !== 'production' })));
  app.use(express.json({ limit: '64kb' }));

  const generalRateLimiter = createRateLimiter({
    windowMs: 60_000,
    max: overrides.apiRateMax || 300,
    message: 'API rate limit exceeded. Please slow down.',
  });
  const authRateLimiter = createRateLimiter({
    windowMs: 15 * 60_000,
    max: overrides.authRateMax || 25,
    message: 'Too many authentication attempts. Please wait a few minutes.',
  });

  app.use('/api', generalRateLimiter);

  const { requireAuth, requireStreamAuth, issueStreamTicket } = createAuthMiddleware(config, store);
  const authController = createAuthController(store, config, simulatorManager, overrides.googleVerifier);

  app.get('/api/health', (req, res) => {
    res.status(200).json({
      status: 'awake',
      storageMode: store.mode,
      simulatorRunning: simulatorManager.running,
      activeMicrogrids: simulatorManager.getActiveCount(),
      indiaSolarActive: Boolean(indiaSolarService),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', createAuthRoutes({ authController, requireAuth, authRateLimiter }));
  app.use('/api/appliances', createApplianceRoutes({ store, simulatorManager, requireAuth }));
  app.use('/api/alerts', createAlertRoutes({ store, requireAuth }));
  app.use(
    '/api/telemetry',
    createTelemetryRoutes({ store, simulatorManager, requireAuth, requireStreamAuth, issueStreamTicket })
  );
  app.use('/api/analytics', createAnalyticsRoutes({ store, simulatorManager, requireAuth, indiaSolarService }));

  const clientBuildDir = path.join(__dirname, '..', 'client', 'build');
  if (config.nodeEnv === 'production' && fs.existsSync(path.join(clientBuildDir, 'index.html'))) {
    app.use(express.static(clientBuildDir));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      return res.sendFile(path.join(clientBuildDir, 'index.html'));
    });
  }

  app.use('/api', (req, res) => {
    res.status(404).json({ msg: 'API endpoint not found.' });
  });

  app.use(errorHandler);

  return { app, config, store, simulatorManager };
}

module.exports = { createApp };
