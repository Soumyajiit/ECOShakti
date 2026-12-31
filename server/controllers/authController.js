const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { OAuth2Client } = require('google-auth-library');
const {
  validateRegisterInput,
  validateLoginInput,
  validateProfileInput,
  validatePasswordChangeInput,
} = require('../utils/validators');
const { signAccessToken } = require('../middleware/auth');

const DUMMY_PASSWORD_HASH = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 12);

const DEFAULT_APPLIANCES = [
  { name: 'Refrigerator (Inverter)', power: 180, category: 'Kitchen', priority: 'essential', isOn: true },
  { name: 'Ceiling Fans (x3)', power: 210, category: 'Cooling', priority: 'essential', isOn: true },
  { name: 'LED Home Lighting', power: 95, category: 'Lighting', priority: 'essential', isOn: true },
  { name: 'Wi-Fi Router & Workstation', power: 140, category: 'Computing', priority: 'essential', isOn: true },
  { name: 'Air Conditioner (1.5 Ton)', power: 1450, category: 'Cooling', priority: 'sheddable', isOn: false },
  { name: 'Water Pump (0.5 HP)', power: 420, category: 'Backup', priority: 'sheddable', isOn: false },
];

async function seedUserAppliancesIfEmpty(store, userId) {
  const existing = await store.listAppliances(userId);
  if (existing.length > 0) return;
  for (const app of DEFAULT_APPLIANCES) {
    await store.createAppliance(userId, app);
  }
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    authProvider: user.authProvider || 'local',
    avatarUrl: user.avatarUrl || '',
    profile: user.profile || {
      siteName: 'ECOShakti Rooftop Microgrid',
      locationName: 'Bhadla Solar Park, Rajasthan',
      pvRatedWatts: 4000,
      batteryCapacityWh: 10000,
      batteryMinSoc: 10,
      inverterRatedVA: 5000,
      tariffImportPerKwh: 6.5,
      tariffExportPerKwh: 3.5,
    },
  };
}

function createAuthController(store, config, simulatorManager = null, googleVerifier = null) {
  const oauthClient = config.googleClientId ? new OAuth2Client(config.googleClientId) : null;

  async function verifyGoogleToken(idToken) {
    if (typeof googleVerifier === 'function') {
      return googleVerifier(idToken, config.googleClientId);
    }
    const ticket = await oauthClient.verifyIdToken({
      idToken,
      audience: config.googleClientId,
    });
    return ticket.getPayload();
  }

  async function googleConfig(req, res) {
    return res.json({
      enabled: Boolean(config.googleClientId),
      clientId: config.googleClientId || null,
    });
  }

  async function googleLogin(req, res, next) {
    try {
      if (!config.googleClientId) {
        return res.status(503).json({
          msg: 'Google Sign-In is not configured on this server yet. Set GOOGLE_CLIENT_ID to enable it.',
        });
      }

      const credential = typeof req.body?.credential === 'string' ? req.body.credential.trim() : '';
      if (!credential) {
        return res.status(400).json({ msg: 'Google credential token is required.' });
      }

      let payload;
      try {
        payload = await verifyGoogleToken(credential);
      } catch {
        return res.status(401).json({ msg: 'Invalid or expired Google sign-in token.' });
      }

      if (!payload || !payload.email || payload.email_verified !== true || !payload.sub) {
        return res.status(401).json({ msg: 'Google account email could not be verified.' });
      }

      const email = payload.email.trim().toLowerCase();
      const googleId = String(payload.sub);
      const avatarUrl = typeof payload.picture === 'string' ? payload.picture.slice(0, 500) : '';
      const rawName = typeof payload.name === 'string' ? payload.name.trim() : email.split('@')[0];
      const name = rawName.length >= 2 ? rawName.slice(0, 60) : 'Operator';

      let user = await store.findUserByEmail(email);
      let isNewUser = false;

      if (!user) {
        isNewUser = true;
        const randomSecret = crypto.randomBytes(48).toString('hex');
        const passwordHash = await bcrypt.hash(randomSecret, 12);
        user = await store.createUser({
          name,
          email,
          passwordHash,
          role: 'operator',
          authProvider: 'google',
          googleId,
          avatarUrl,
        });
      } else if (user.googleId !== googleId || (avatarUrl && user.avatarUrl !== avatarUrl)) {
        user = await store.linkGoogleAccount(user.id, { googleId, avatarUrl: avatarUrl || user.avatarUrl });
      }

      await seedUserAppliancesIfEmpty(store, user.id);

      const token = signAccessToken(user, config);
      return res.status(isNewUser ? 201 : 200).json({
        token,
        user: sanitizeUser(user),
      });
    } catch (err) {
      return next(err);
    }
  }
  async function register(req, res, next) {
    try {
      const { error, value } = validateRegisterInput(req.body);
      if (error) {
        return res.status(400).json({ msg: error });
      }

      const existing = await store.findUserByEmail(value.email);
      if (existing) {
        return res.status(409).json({ msg: 'An account with this email already exists.' });
      }

      const passwordHash = await bcrypt.hash(value.password, 12);
      const user = await store.createUser({
        name: value.name,
        email: value.email,
        passwordHash,
        role: 'operator',
      });

      await seedUserAppliancesIfEmpty(store, user.id);

      const token = signAccessToken(user, config);
      return res.status(201).json({
        token,
        user: sanitizeUser(user),
      });
    } catch (err) {
      return next(err);
    }
  }

  async function login(req, res, next) {
    try {
      const { error, value } = validateLoginInput(req.body);
      if (error) {
        return res.status(400).json({ msg: error });
      }

      const user = await store.findUserByEmail(value.email);
      if (!user) {
        // Perform dummy compare to avoid revealing whether an account exists via timing
        await bcrypt.compare(value.password, DUMMY_PASSWORD_HASH);
        return res.status(401).json({ msg: 'Invalid email or password.' });
      }

      const isMatch = await bcrypt.compare(value.password, user.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ msg: 'Invalid email or password.' });
      }

      await seedUserAppliancesIfEmpty(store, user.id);

      const token = signAccessToken(user, config);
      return res.json({
        token,
        user: sanitizeUser(user),
      });
    } catch (err) {
      return next(err);
    }
  }

  async function me(req, res) {
    return res.json({ user: sanitizeUser(req.user) });
  }

  async function getProfile(req, res) {
    return res.json({ user: sanitizeUser(req.user) });
  }

  async function updateProfile(req, res, next) {
    try {
      const { error, value } = validateProfileInput(req.body);
      if (error) {
        return res.status(400).json({ msg: error });
      }

      const updated = await store.updateUserProfile(req.user.id, value);
      if (!updated) {
        return res.status(404).json({ msg: 'User account not found.' });
      }

      if (simulatorManager && simulatorManager.simulators?.has(req.user.id)) {
        const sim = simulatorManager.simulators.get(req.user.id);
        sim.applySpecs(updated.profile);
        await sim.tick({ force: true }).catch(() => null);
      }

      return res.json({ user: sanitizeUser(updated) });
    } catch (err) {
      return next(err);
    }
  }

  async function changePassword(req, res, next) {
    try {
      const { error, value } = validatePasswordChangeInput(req.body);
      if (error) {
        return res.status(400).json({ msg: error });
      }

      const user = await store.findUserById(req.user.id, { includePasswordHash: true });
      if (!user || !user.passwordHash) {
        return res.status(404).json({ msg: 'User account not found.' });
      }

      const isMatch = await bcrypt.compare(value.currentPassword, user.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ msg: 'Current password is incorrect.' });
      }

      const passwordHash = await bcrypt.hash(value.newPassword, 12);
      await store.updateUserPassword(req.user.id, passwordHash);

      return res.json({ msg: 'Password updated successfully.' });
    } catch (err) {
      return next(err);
    }
  }

  return { register, login, googleConfig, googleLogin, me, getProfile, updateProfile, changePassword };
}

module.exports = { createAuthController, seedUserAppliancesIfEmpty, DEFAULT_APPLIANCES, sanitizeUser };
