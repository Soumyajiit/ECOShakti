const bcrypt = require('bcryptjs');
const { validateRegisterInput, validateLoginInput } = require('../utils/validators');
const { signAccessToken } = require('../middleware/auth');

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

function createAuthController(store, config) {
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
        user: { id: user.id, name: user.name, email: user.email, role: user.role },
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
        user: { id: user.id, name: user.name, email: user.email, role: user.role },
      });
    } catch (err) {
      return next(err);
    }
  }

  async function me(req, res) {
    return res.json({
      user: {
        id: req.user.id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role,
      },
    });
  }

  return { register, login, me };
}

module.exports = { createAuthController, seedUserAppliancesIfEmpty, DEFAULT_APPLIANCES };
