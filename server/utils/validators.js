const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const APPLIANCE_CATEGORIES = new Set(['Cooling', 'Kitchen', 'Lighting', 'Computing', 'Backup', 'Other']);
const APPLIANCE_PRIORITIES = new Set(['essential', 'sheddable']);

function validateRegisterInput(body = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (name.length < 2 || name.length > 60) {
    return { error: 'Full name must be between 2 and 60 characters.' };
  }
  if (!EMAIL_REGEX.test(email) || email.length > 120) {
    return { error: 'Please provide a valid email address.' };
  }
  if (password.length < 8 || password.length > 128) {
    return { error: 'Password must be between 8 and 128 characters.' };
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return { error: 'Password must contain at least one letter and one number.' };
  }
  return { value: { name, email, password } };
}

function validateLoginInput(body = {}) {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!EMAIL_REGEX.test(email) || !password) {
    return { error: 'Valid email and password are required.' };
  }
  return { value: { email, password } };
}

function validateApplianceInput(body = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const power = Number(body.power);
  const category = typeof body.category === 'string' && APPLIANCE_CATEGORIES.has(body.category) ? body.category : 'Other';
  const priority = typeof body.priority === 'string' && APPLIANCE_PRIORITIES.has(body.priority) ? body.priority : 'sheddable';
  const isOn = Boolean(body.isOn);

  if (name.length < 2 || name.length > 60) {
    return { error: 'Appliance name must be between 2 and 60 characters.' };
  }
  if (!Number.isFinite(power) || power < 1 || power > 15000) {
    return { error: 'Power rating must be between 1 W and 15,000 W.' };
  }
  return {
    value: {
      name,
      power: Math.round(power),
      category,
      priority,
      isOn,
    },
  };
}

function validateTelemetryEntry(body = {}) {
  const time = typeof body.time === 'string' ? body.time.trim() : '';
  const generationW = Number(body.generationW ?? body.generation);
  const consumptionW = Number(body.consumptionW ?? body.consumption);
  const batterySoc = Number(body.batterySoc ?? body.battery);
  const sunlightPct = Number(body.sunlightPct ?? body.sunlight);

  if (!/^\d{2}:\d{2}$/.test(time)) {
    return { error: 'Time must be in HH:MM format.' };
  }
  if (!Number.isFinite(generationW) || generationW < 0 || generationW > 10000) {
    return { error: 'Generation must be between 0 and 10,000 W.' };
  }
  if (!Number.isFinite(consumptionW) || consumptionW < 0 || consumptionW > 20000) {
    return { error: 'Consumption must be between 0 and 20,000 W.' };
  }
  if (!Number.isFinite(batterySoc) || batterySoc < 0 || batterySoc > 100) {
    return { error: 'Battery SoC must be between 0% and 100%.' };
  }
  if (!Number.isFinite(sunlightPct) || sunlightPct < 0 || sunlightPct > 100) {
    return { error: 'Sunlight must be between 0% and 100%.' };
  }

  return {
    value: {
      time,
      generationW: Math.round(generationW),
      consumptionW: Math.round(consumptionW),
      batterySoc: Math.round(batterySoc * 10) / 10,
      sunlightPct: Math.round(sunlightPct),
    },
  };
}

module.exports = {
  validateRegisterInput,
  validateLoginInput,
  validateApplianceInput,
  validateTelemetryEntry,
};
