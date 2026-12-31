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

function validateProfileInput(body = {}) {
  const updates = {};

  if (body.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2 || name.length > 60) {
      return { error: 'Full name must be between 2 and 60 characters.' };
    }
    updates.name = name;
  }

  if (body.siteName !== undefined) {
    const siteName = typeof body.siteName === 'string' ? body.siteName.trim() : '';
    if (siteName.length < 2 || siteName.length > 80) {
      return { error: 'Site name must be between 2 and 80 characters.' };
    }
    updates.siteName = siteName;
  }

  if (body.locationName !== undefined) {
    const locationName = typeof body.locationName === 'string' ? body.locationName.trim() : '';
    if (locationName.length > 80) {
      return { error: 'Location must be 80 characters or fewer.' };
    }
    updates.locationName = locationName || 'Bhadla Solar Park, Rajasthan';
  }

  if (body.pvRatedWatts !== undefined) {
    const v = Number(body.pvRatedWatts);
    if (!Number.isFinite(v) || v < 500 || v > 50000) {
      return { error: 'PV array rating must be between 500 Wp and 50,000 Wp.' };
    }
    updates.pvRatedWatts = Math.round(v);
  }

  if (body.batteryCapacityWh !== undefined) {
    const v = Number(body.batteryCapacityWh);
    if (!Number.isFinite(v) || v < 1000 || v > 100000) {
      return { error: 'Battery capacity must be between 1 kWh and 100 kWh.' };
    }
    updates.batteryCapacityWh = Math.round(v);
  }

  if (body.batteryMinSoc !== undefined) {
    const v = Number(body.batteryMinSoc);
    if (!Number.isFinite(v) || v < 5 || v > 85) {
      return { error: 'Minimum battery reserve SoC must be between 5% and 85%.' };
    }
    updates.batteryMinSoc = Math.round(v);
  }

  if (body.inverterRatedVA !== undefined) {
    const v = Number(body.inverterRatedVA);
    if (!Number.isFinite(v) || v < 500 || v > 60000) {
      return { error: 'Inverter rating must be between 500 VA and 60,000 VA.' };
    }
    updates.inverterRatedVA = Math.round(v);
  }

  if (body.tariffImportPerKwh !== undefined) {
    const v = Number(body.tariffImportPerKwh);
    if (!Number.isFinite(v) || v < 0.5 || v > 50) {
      return { error: 'Import tariff must be between ₹0.50 and ₹50.00 per kWh.' };
    }
    updates.tariffImportPerKwh = Number(v.toFixed(2));
  }

  if (body.tariffExportPerKwh !== undefined) {
    const v = Number(body.tariffExportPerKwh);
    if (!Number.isFinite(v) || v < 0 || v > 50) {
      return { error: 'Export tariff must be between ₹0.00 and ₹50.00 per kWh.' };
    }
    updates.tariffExportPerKwh = Number(v.toFixed(2));
  }

  if (Object.keys(updates).length === 0) {
    return { error: 'No valid profile fields provided.' };
  }

  return { value: updates };
}

function validatePasswordChangeInput(body = {}) {
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

  if (!currentPassword) {
    return { error: 'Current password is required.' };
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    return { error: 'New password must be between 8 and 128 characters.' };
  }
  if (!/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
    return { error: 'New password must contain at least one letter and one number.' };
  }
  if (newPassword === currentPassword) {
    return { error: 'New password must be different from your current password.' };
  }
  return { value: { currentPassword, newPassword } };
}

module.exports = {
  validateRegisterInput,
  validateLoginInput,
  validateApplianceInput,
  validateTelemetryEntry,
  validateProfileInput,
  validatePasswordChangeInput,
};
