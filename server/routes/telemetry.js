const express = require('express');
const { validateTelemetryEntry } = require('../utils/validators');
const { WEATHER_PROFILES, FAULT_SCENARIOS } = require('../services/simulator');

function createTelemetryRoutes({ store, simulatorManager, requireAuth, requireStreamAuth, issueStreamTicket }) {
  const router = express.Router();

  router.get('/snapshot', requireAuth, async (req, res, next) => {
    try {
      const sim = await simulatorManager.getSimulator(req.user.id);
      const limit = Math.min(240, Math.max(10, Number(req.query.limit) || 96));
      const series = await store.listTelemetryPoints(req.user.id, limit);
      const alerts = await store.listAlerts(req.user.id, 40);
      res.json({
        ...sim.getSnapshot(),
        series,
        alerts,
        options: {
          weatherProfiles: WEATHER_PROFILES,
          faultScenarios: FAULT_SCENARIOS,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/stream-ticket', requireAuth, (req, res) => {
    const ticket = issueStreamTicket(req.user.id);
    res.json({ ticket, expiresInSec: 30 });
  });

  router.get('/stream', requireStreamAuth, async (req, res, next) => {
    try {
      const sim = await simulatorManager.getSimulator(req.user.id);
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const sendEvent = (event, data) => {
        res.write(`event: ${event}\n`);
        res.write(`data: ${JSON.stringify(data)}\n\n`);
      };

      sendEvent('telemetry', sim.getSnapshot());

      const onTelemetry = (payload) => sendEvent('telemetry', payload);
      const onAlert = (alert) => sendEvent('alert', alert);

      sim.on('telemetry', onTelemetry);
      sim.on('alert', onAlert);

      const heartbeat = setInterval(() => {
        res.write(': keepalive\n\n');
      }, 15_000);

      req.on('close', () => {
        clearInterval(heartbeat);
        sim.off('telemetry', onTelemetry);
        sim.off('alert', onAlert);
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/manual', requireAuth, async (req, res, next) => {
    try {
      const { error, value } = validateTelemetryEntry(req.body);
      if (error) {
        return res.status(400).json({ msg: error });
      }
      const sim = await simulatorManager.getSimulator(req.user.id);
      const point = {
        simDate: sim.simDate,
        time: value.time,
        timestampMs: Date.now(),
        generationW: value.generationW,
        consumptionW: value.consumptionW,
        batterySoc: value.batterySoc,
        sunlightPct: value.sunlightPct,
        irradianceWm2: value.sunlightPct * 10,
        batteryPowerW: value.generationW - value.consumptionW,
        gridPowerW: 0,
        faultCode: 'none',
        isAnomaly: value.sunlightPct > 20 && value.generationW < value.sunlightPct * 40 * 0.55,
        source: 'manual',
      };
      await store.appendTelemetryPoint(req.user.id, point);
      await store.createAlert({
        userId: req.user.id,
        title: 'Manual Calibration Reading Logged',
        message: `Recorded manual point at ${point.time}: ${point.generationW} W gen / ${point.consumptionW} W load.`,
        severity: 'info',
        source: 'operator',
        code: null,
      });
      return res.status(201).json({ point });
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/simulator', requireAuth, async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
      const sim = await simulatorManager.getSimulator(req.user.id);
      const snapshot = await sim.updateConfig(body);
      return res.json(snapshot);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/simulator/reset', requireAuth, async (req, res, next) => {
    try {
      const sim = await simulatorManager.getSimulator(req.user.id);
      const snapshot = await sim.reset();
      return res.json(snapshot);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = createTelemetryRoutes;
