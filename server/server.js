require('dotenv').config();
const { createApp } = require('./app');

async function startServer() {
  const { app, config, store, simulatorManager } = await createApp();
  simulatorManager.startAll();

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`[server] ECOShakti API running on http://localhost:${config.port} (${config.nodeEnv})`);
  });

  const shutdown = async () => {
    console.log('[server] Shutting down gracefully...');
    simulatorManager.stopAll();
    server.close(async () => {
      await store.close?.();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('[server] Fatal startup error:', err.message);
  process.exit(1);
});
