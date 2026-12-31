const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../app');

const TEST_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

async function startTestServer(overrides = {}) {
  const { app, store, simulatorManager } = await createApp({
    NODE_ENV: 'test',
    JWT_SECRET: TEST_SECRET,
    SQLITE_PATH: ':memory:',
    MONGO_URI: '',
    SEED_DEMO_USER: 'true',
    apiRateMax: 1000,
    authRateMax: 100,
    ...overrides,
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    store,
    simulatorManager,
    async close() {
      simulatorManager.stopAll();
      await new Promise((resolve) => server.close(resolve));
      await store.close();
    },
  };
}

test('security headers, auth guard, registration validation, and login flow', async () => {
  const ctx = await startTestServer();
  try {
    const health = await fetch(`${ctx.baseUrl}/api/health`);
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('x-frame-options'), 'DENY');
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.headers.get('x-powered-by'), null);

    const unauth = await fetch(`${ctx.baseUrl}/api/appliances`);
    assert.equal(unauth.status, 401);

    const weakReg = await fetch(`${ctx.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test User', email: 'test@example.com', password: 'weak' }),
    });
    assert.equal(weakReg.status, 400);

    const reg = await fetch(`${ctx.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Ananya Sen', email: 'ananya@example.com', password: 'SolarPower2026' }),
    });
    assert.equal(reg.status, 201);
    const regBody = await reg.json();
    assert.ok(regBody.token);
    assert.equal(regBody.user.email, 'ananya@example.com');

    const me = await fetch(`${ctx.baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${regBody.token}` },
    });
    assert.equal(me.status, 200);
    const meBody = await me.json();
    assert.equal(meBody.user.name, 'Ananya Sen');

    const badLogin = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ananya@example.com', password: 'WrongPassword1' }),
    });
    assert.equal(badLogin.status, 401);
  } finally {
    await ctx.close();
  }
});

test('appliance CRUD, simulator fault injection, and single-use SSE stream ticket', async () => {
  const ctx = await startTestServer();
  try {
    const login = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'demo@ecoshakti.local', password: 'EcoDemo2026!' }),
    });
    assert.equal(login.status, 200);
    const { token } = await login.json();
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    const createRes = await fetch(`${ctx.baseUrl}/api/appliances`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ name: 'Electric Kettle', power: 1500, category: 'Kitchen', priority: 'sheddable', isOn: true }),
    });
    assert.equal(createRes.status, 201);
    const { appliance } = await createRes.json();
    assert.equal(appliance.isOn, true);

    const faultRes = await fetch(`${ctx.baseUrl}/api/telemetry/simulator`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ faultCode: 'grid_outage' }),
    });
    assert.equal(faultRes.status, 200);
    const faultSnapshot = await faultRes.json();
    assert.equal(faultSnapshot.frame.gridStatus, 'Islanded');

    const appsAfter = await fetch(`${ctx.baseUrl}/api/appliances`, { headers: authHeaders }).then((r) => r.json());
    const kettleAfter = appsAfter.appliances.find((a) => a.id === appliance.id);
    assert.equal(kettleAfter.isOn, false, 'sheddable appliance should be shed on grid outage');

    const delRes = await fetch(`${ctx.baseUrl}/api/appliances/${appliance.id}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    assert.equal(delRes.status, 200);

    const ticketRes = await fetch(`${ctx.baseUrl}/api/telemetry/stream-ticket`, {
      method: 'POST',
      headers: authHeaders,
    });
    const { ticket } = await ticketRes.json();
    assert.ok(ticket);

    const ac = new AbortController();
    const streamRes = await fetch(`${ctx.baseUrl}/api/telemetry/stream?ticket=${ticket}`, { signal: ac.signal });
    assert.equal(streamRes.status, 200);
    ac.abort();

    const reuseRes = await fetch(`${ctx.baseUrl}/api/telemetry/stream?ticket=${ticket}`);
    assert.equal(reuseRes.status, 401);

    const histRes = await fetch(`${ctx.baseUrl}/api/analytics/history`, { headers: authHeaders }).then((r) => r.json());
    assert.equal(histRes.days.length, 7);
    const econRes = await fetch(`${ctx.baseUrl}/api/analytics/economy`, { headers: authHeaders }).then((r) => r.json());
    assert.equal(econRes.months.length, 6);
  } finally {
    await ctx.close();
  }
});

test('multi-user isolation: telemetry, faults, alerts, and appliances never leak across accounts', async () => {
  const ctx = await startTestServer();
  try {
    const regA = await fetch(`${ctx.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'User Alpha', email: 'alpha@example.com', password: 'AlphaUser2026' }),
    }).then((r) => r.json());

    const regB = await fetch(`${ctx.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'User Beta', email: 'beta@example.com', password: 'BetaUser2026' }),
    }).then((r) => r.json());

    const headersA = { 'Content-Type': 'application/json', Authorization: `Bearer ${regA.token}` };
    const headersB = { 'Content-Type': 'application/json', Authorization: `Bearer ${regB.token}` };

    // User A creates a 3000 W load and turns it ON, then injects grid_outage + load spike
    const appARes = await fetch(`${ctx.baseUrl}/api/appliances`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ name: 'EV Charger', power: 3000, category: 'Backup', priority: 'essential', isOn: true }),
    }).then((r) => r.json());

    // User B turns ON a 1450 W sheddable AC
    const appsB = await fetch(`${ctx.baseUrl}/api/appliances`, { headers: headersB }).then((r) => r.json());
    const acB = appsB.appliances.find((a) => a.name.includes('Air Conditioner'));
    await fetch(`${ctx.baseUrl}/api/appliances/${acB.id}`, {
      method: 'PATCH',
      headers: headersB,
      body: JSON.stringify({ isOn: true }),
    });

    // User A triggers grid_outage and weather overcast
    await fetch(`${ctx.baseUrl}/api/telemetry/simulator`, {
      method: 'PATCH',
      headers: headersA,
      body: JSON.stringify({ faultCode: 'grid_outage', weather: 'overcast' }),
    });

    // User A cannot delete User B's appliance
    const crossDelete = await fetch(`${ctx.baseUrl}/api/appliances/${acB.id}`, {
      method: 'DELETE',
      headers: headersA,
    });
    assert.equal(crossDelete.status, 404);

    // Check User A vs User B snapshots
    const snapA = await fetch(`${ctx.baseUrl}/api/telemetry/snapshot`, { headers: headersA }).then((r) => r.json());
    const snapB = await fetch(`${ctx.baseUrl}/api/telemetry/snapshot`, { headers: headersB }).then((r) => r.json());

    assert.equal(snapA.config.faultCode, 'grid_outage');
    assert.equal(snapA.config.weather, 'overcast');
    assert.equal(snapB.config.faultCode, 'none');
    assert.equal(snapB.config.weather, 'clear');

    // User A's appliance load includes EV Charger (3000W); User B's does not
    assert.ok(snapA.frame.applianceLoadW >= 3000);
    assert.ok(snapB.frame.applianceLoadW < 2500);
    assert.notEqual(appARes.appliance.id, acB.id);

    // User B must not see User A's outage alert, and User B's AC must remain ON
    assert.equal(snapB.alerts.some((a) => a.code === 'FAULT_GRID_OUTAGE'), false);
    assert.equal(snapA.alerts.some((a) => a.code === 'FAULT_GRID_OUTAGE'), true);

    const appsBAfter = await fetch(`${ctx.baseUrl}/api/appliances`, { headers: headersB }).then((r) => r.json());
    assert.equal(appsBAfter.appliances.find((a) => a.id === acB.id).isOn, true);
  } finally {
    await ctx.close();
  }
});

test('CORS allows same-origin POST login in production and rejects untrusted origins', async () => {
  const prodCtx = await startTestServer({
    NODE_ENV: 'production',
    CORS_ORIGINS: 'http://localhost:3000',
  });
  try {
    const sameOriginLogin = await fetch(`${prodCtx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: prodCtx.baseUrl,
      },
      body: JSON.stringify({ email: 'demo@ecoshakti.local', password: 'EcoDemo2026!' }),
    });
    assert.equal(sameOriginLogin.status, 200);
    const loginBody = await sameOriginLogin.json();
    assert.ok(loginBody.token);
    assert.equal(sameOriginLogin.headers.get('access-control-allow-origin'), prodCtx.baseUrl);

    const untrustedOrigin = await fetch(`${prodCtx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example.com',
      },
      body: JSON.stringify({ email: 'demo@ecoshakti.local', password: 'EcoDemo2026!' }),
    });
    assert.equal(untrustedOrigin.status, 403);
    const errBody = await untrustedOrigin.json();
    assert.equal(errBody.msg, 'Origin not allowed by CORS policy');
  } finally {
    await prodCtx.close();
  }
});

test('CORS allows loopback dev ports in non-production mode', async () => {
  const devCtx = await startTestServer({
    NODE_ENV: 'development',
    CORS_ORIGINS: 'http://localhost:3000',
  });
  try {
    const altPortRes = await fetch(`${devCtx.baseUrl}/api/health`, {
      headers: { Origin: 'http://localhost:3001' },
    });
    assert.equal(altPortRes.status, 200);
    assert.equal(altPortRes.headers.get('access-control-allow-origin'), 'http://localhost:3001');
  } finally {
    await devCtx.close();
  }
});

test('CORS allows hosted Netlify origin by default in production', async () => {
  const prevCors = process.env.CORS_ORIGINS;
  delete process.env.CORS_ORIGINS;
  const prodCtx = await startTestServer({ NODE_ENV: 'production' });
  try {
    const preflight = await fetch(`${prodCtx.baseUrl}/api/auth/login`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://eco-shakti.netlify.app',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://eco-shakti.netlify.app');
    assert.equal(preflight.headers.get('cross-origin-resource-policy'), 'cross-origin');
  } finally {
    if (prevCors !== undefined) process.env.CORS_ORIGINS = prevCors;
    await prodCtx.close();
  }
});

test('concurrent fault ticks never create cloned unacknowledged alerts', async () => {
  const ctx = await startTestServer();
  try {
    const login = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'demo@ecoshakti.local', password: 'EcoDemo2026!' }),
    }).then((r) => r.json());

    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` };
    const sim = await ctx.simulatorManager.getSimulator(login.user.id);

    await Promise.all([
      fetch(`${ctx.baseUrl}/api/telemetry/simulator`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ faultCode: 'bms_cell_imbalance' }),
      }),
      sim.tick({ force: true }),
      sim.tick(),
    ]);

    const alertsRes = await fetch(`${ctx.baseUrl}/api/alerts`, { headers }).then((r) => r.json());
    const bmsAlerts = alertsRes.alerts.filter((a) => a.code === 'FAULT_BMS_LIMIT' && !a.acknowledged);
    assert.equal(bmsAlerts.length, 1);
  } finally {
    await ctx.close();
  }
});

test('per-user profile updates specs, tariffs, and simulator in isolation', async () => {
  const ctx = await startTestServer();
  try {
    const regA = await fetch(`${ctx.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Riya Das', email: 'riya@example.com', password: 'RiyaSolar2026' }),
    }).then((r) => r.json());

    const regB = await fetch(`${ctx.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Arjun Roy', email: 'arjun@example.com', password: 'ArjunSolar2026' }),
    }).then((r) => r.json());

    const headersA = { 'Content-Type': 'application/json', Authorization: `Bearer ${regA.token}` };
    const headersB = { 'Content-Type': 'application/json', Authorization: `Bearer ${regB.token}` };

    // Initialize both simulators before profile update
    await fetch(`${ctx.baseUrl}/api/telemetry/snapshot`, { headers: headersA });
    await fetch(`${ctx.baseUrl}/api/telemetry/snapshot`, { headers: headersB });

    const patchRes = await fetch(`${ctx.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: headersA,
      body: JSON.stringify({
        name: 'Riya Sen',
        siteName: 'Kolkata Rooftop Lab',
        locationName: 'Kolkata, West Bengal',
        pvRatedWatts: 8000,
        batteryCapacityWh: 20000,
        batteryMinSoc: 20,
        inverterRatedVA: 10000,
        tariffImportPerKwh: 8.2,
        tariffExportPerKwh: 4.1,
      }),
    });
    assert.equal(patchRes.status, 200);
    const patched = await patchRes.json();
    assert.equal(patched.user.name, 'Riya Sen');
    assert.equal(patched.user.profile.siteName, 'Kolkata Rooftop Lab');
    assert.equal(patched.user.profile.pvRatedWatts, 8000);
    assert.equal(patched.user.profile.batteryCapacityWh, 20000);
    assert.equal(patched.user.profile.tariffImportPerKwh, 8.2);

    const snapA = await fetch(`${ctx.baseUrl}/api/telemetry/snapshot`, { headers: headersA }).then((r) => r.json());
    const snapB = await fetch(`${ctx.baseUrl}/api/telemetry/snapshot`, { headers: headersB }).then((r) => r.json());

    assert.equal(snapA.specs.pvRatedWatts, 8000);
    assert.equal(snapA.specs.batteryCapacityWh, 20000);
    assert.equal(snapA.specs.batteryMinSoc, 20);
    assert.equal(snapA.specs.siteName, 'Kolkata Rooftop Lab');
    assert.equal(snapB.specs.pvRatedWatts, 4000);
    assert.equal(snapB.specs.batteryCapacityWh, 10000);

    const econA = await fetch(`${ctx.baseUrl}/api/analytics/economy`, { headers: headersA }).then((r) => r.json());
    const econB = await fetch(`${ctx.baseUrl}/api/analytics/economy`, { headers: headersB }).then((r) => r.json());
    assert.equal(econA.tariffs.importPerKwh, 8.2);
    assert.equal(econA.tariffs.exportPerKwh, 4.1);
    assert.equal(econB.tariffs.importPerKwh, 6.5);
    assert.equal(econB.tariffs.exportPerKwh, 3.5);
  } finally {
    await ctx.close();
  }
});

test('password change validates current password and updates login credentials', async () => {
  const ctx = await startTestServer();
  try {
    const reg = await fetch(`${ctx.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Pass Tester', email: 'pwtest@example.com', password: 'OldPassword123' }),
    }).then((r) => r.json());
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` };

    const wrongRes = await fetch(`${ctx.baseUrl}/api/auth/password`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ currentPassword: 'WrongPassword1', newPassword: 'NewPassword456' }),
    });
    assert.equal(wrongRes.status, 401);

    const okRes = await fetch(`${ctx.baseUrl}/api/auth/password`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ currentPassword: 'OldPassword123', newPassword: 'NewPassword456' }),
    });
    assert.equal(okRes.status, 200);

    const oldLogin = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'pwtest@example.com', password: 'OldPassword123' }),
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'pwtest@example.com', password: 'NewPassword456' }),
    });
    assert.equal(newLogin.status, 200);
  } finally {
    await ctx.close();
  }
});

test('simulator updateConfig safely ignores prototype keys', async () => {
  const ctx = await startTestServer();
  try {
    const login = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'demo@ecoshakti.local', password: 'EcoDemo2026!' }),
    }).then((r) => r.json());
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` };

    const res = await fetch(`${ctx.baseUrl}/api/telemetry/simulator`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ weather: 'constructor', faultCode: 'toString' }),
    });
    assert.equal(res.status, 200);
    const snap = await res.json();
    assert.equal(snap.config.weather, 'clear');
    assert.equal(snap.config.faultCode, 'none');
  } finally {
    await ctx.close();
  }
});

test('Google Sign-In config, unconfigured 503 guard, verified auto-registration, and unverified rejection', async () => {
  const unconfigured = await startTestServer({ GOOGLE_CLIENT_ID: '' });
  try {
    const cfg = await fetch(`${unconfigured.baseUrl}/api/auth/google/config`).then((r) => r.json());
    assert.equal(cfg.enabled, false);
    assert.equal(cfg.clientId, null);

    const res = await fetch(`${unconfigured.baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'dummy' }),
    });
    assert.equal(res.status, 503);
  } finally {
    await unconfigured.close();
  }

  const configured = await startTestServer({
    GOOGLE_CLIENT_ID: 'test-client-id.apps.googleusercontent.com',
    googleVerifier: async (idToken) => {
      if (idToken === 'valid-verified') {
        return {
          sub: 'google-sub-12345',
          email: 'priya.google@example.com',
          email_verified: true,
          name: 'Priya Sharma',
          picture: 'https://lh3.googleusercontent.com/a/priya',
        };
      }
      if (idToken === 'unverified') {
        return {
          sub: 'google-sub-99999',
          email: 'unverified@example.com',
          email_verified: false,
          name: 'Unverified User',
        };
      }
      throw new Error('Invalid token');
    },
  });

  try {
    const cfg = await fetch(`${configured.baseUrl}/api/auth/google/config`).then((r) => r.json());
    assert.equal(cfg.enabled, true);
    assert.equal(cfg.clientId, 'test-client-id.apps.googleusercontent.com');

    const badToken = await fetch(`${configured.baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'bad-token' }),
    });
    assert.equal(badToken.status, 401);

    const unverified = await fetch(`${configured.baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'unverified' }),
    });
    assert.equal(unverified.status, 401);

    const firstSignIn = await fetch(`${configured.baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'valid-verified' }),
    });
    assert.equal(firstSignIn.status, 201);
    const firstBody = await firstSignIn.json();
    assert.ok(firstBody.token);
    assert.equal(firstBody.user.authProvider, 'google');
    assert.equal(firstBody.user.email, 'priya.google@example.com');
    assert.equal(firstBody.user.avatarUrl, 'https://lh3.googleusercontent.com/a/priya');

    const secondSignIn = await fetch(`${configured.baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'valid-verified' }),
    });
    assert.equal(secondSignIn.status, 200);
    const secondBody = await secondSignIn.json();
    assert.equal(secondBody.user.id, firstBody.user.id);
  } finally {
    await configured.close();
  }
});
