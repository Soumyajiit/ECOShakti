const express = require('express');

function createAuthRoutes({ authController, requireAuth, authRateLimiter }) {
  const router = express.Router();

  router.post('/register', authRateLimiter, authController.register);
  router.post('/login', authRateLimiter, authController.login);
  router.get('/me', requireAuth, authController.me);

  return router;
}

module.exports = createAuthRoutes;
