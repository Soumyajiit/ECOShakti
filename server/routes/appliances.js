const express = require('express');
const { validateApplianceInput } = require('../utils/validators');

function createApplianceRoutes({ store, simulatorManager, requireAuth }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const appliances = await store.listAppliances(req.user.id);
      const spikeLogs = await store.listSpikeLogs(req.user.id, 30);
      res.json({ appliances, spikeLogs });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const { error, value } = validateApplianceInput(req.body);
      if (error) {
        return res.status(400).json({ msg: error });
      }
      const appliance = await store.createAppliance(req.user.id, value);
      const sim = await simulatorManager.getSimulator(req.user.id);
      await sim.tick({ force: true });
      return res.status(201).json({ appliance });
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const updates = {};
      if (typeof req.body.isOn === 'boolean') updates.isOn = req.body.isOn;
      if (typeof req.body.priority === 'string' && ['essential', 'sheddable'].includes(req.body.priority)) {
        updates.priority = req.body.priority;
      }
      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ msg: 'No valid appliance update fields provided.' });
      }
      const appliance = await store.updateAppliance(req.user.id, req.params.id, updates);
      if (!appliance) {
        return res.status(404).json({ msg: 'Appliance not found.' });
      }
      const sim = await simulatorManager.getSimulator(req.user.id);
      await sim.tick({ force: true });
      return res.json({ appliance });
    } catch (err) {
      return next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const deleted = await store.deleteAppliance(req.user.id, req.params.id);
      if (!deleted) {
        return res.status(404).json({ msg: 'Appliance not found.' });
      }
      const sim = await simulatorManager.getSimulator(req.user.id);
      await sim.tick({ force: true });
      return res.json({ deleted: true });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/shed-non-essential', async (req, res, next) => {
    try {
      const shedCount = await store.shedSheddableAppliances(req.user.id);
      if (shedCount > 0) {
        await store.createAlert({
          userId: req.user.id,
          title: 'Survival Mode — Non-Essential Loads Shed',
          message: `Turned off ${shedCount} sheddable appliance(s) to extend battery backup runtime.`,
          severity: 'info',
          source: 'survival-mode',
          code: null,
        });
      }
      const sim = await simulatorManager.getSimulator(req.user.id);
      await sim.tick({ force: true });
      return res.json({ shedCount });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = createApplianceRoutes;
