const express = require('express');

function createAuthRoutes({ authController, requireAuth, authRateLimiter }) {
  const router = express.Router();

  router.post('/register', authRateLimiter, authController.register);
  router.post('/login', authRateLimiter, authController.login);
  router.get('/google/config', authController.googleConfig);
  router.post('/google', authRateLimiter, authController.googleLogin);
  router.get('/me', requireAuth, authController.me);
  router.get('/profile', requireAuth, authController.getProfile);
  router.patch('/profile', requireAuth, authController.updateProfile);
  router.patch('/password', requireAuth, authController.changePassword);

  return router;
}

module.exports = createAuthRoutes;
