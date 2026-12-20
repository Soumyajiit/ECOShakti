const express = require('express');

function createAlertRoutes({ store, requireAuth }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const alerts = await store.listAlerts(req.user.id, 50);
      res.json({ alerts });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/ack-all', async (req, res, next) => {
    try {
      const updated = await store.acknowledgeAllAlerts(req.user.id);
      res.json({ updated });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/ack', async (req, res, next) => {
    try {
      const updated = await store.acknowledgeAlert(req.user.id, req.params.id);
      if (!updated) {
        return res.status(404).json({ msg: 'Alert not found.' });
      }
      return res.json({ acknowledged: true });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = createAlertRoutes;
