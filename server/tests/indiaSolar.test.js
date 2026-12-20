const test = require('node:test');
const assert = require('node:assert/strict');
const {
  IndiaSolarService,
  parseMeritAllIndiaHtml,
  parseIndianNumber,
} = require('../services/indiaSolarService');
const { createApp } = require('../app');

const TEST_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const SAMPLE_MERIT_HTML = `
<div class="gen_title_sec">DEMAND<br />MET</div>
<div class="gen_value_sec"><span class="counter">2,24,261</span><span> MW</span></div>
<div class="gen_title_sec">RENEWABLE<br />GENERATION</div>
<div class="gen_value_sec"><span class="counter">90,713</span><span> MW</span></div>
<div class="gen_title_sec">STORAGE<br />GENERATION</div>
<div class="gen_value_sec"><span class="counter">464</span><span> MW</span></div>
`;

function makeSampleOpenMeteoJson({ irradiance = 620, temp = 25.4, cloud = 5 } = {}) {
  const today = new Date().toISOString().slice(0, 10);
  const hours = [];
  const sw = [];
  const dir = [];
  const diff = [];
  const temps = [];
  const clouds = [];
  for (let h = 0; h < 24; h += 1) {
    hours.push(`${today}T${String(h).padStart(2, '0')}:00`);
    const dayRatio = h >= 6 && h <= 18 ? Math.sin(((h - 6) * Math.PI) / 12) : 0;
    sw.push(Math.round(irradiance * dayRatio));
    dir.push(Math.round(irradiance * 0.75 * dayRatio));
    diff.push(Math.round(irradiance * 0.25 * dayRatio));
    temps.push(Number((temp - 5 + 7 * dayRatio).toFixed(1)));
    clouds.push(cloud);
  }
  return {
    current: {
      time: `${today}T12:30`,
      temperature_2m: temp,
      cloud_cover: cloud,
      shortwave_radiation: irradiance,
      direct_normal_irradiance: irradiance + 80,
      global_tilted_irradiance: irradiance + 30,
    },
    hourly: {
      time: hours,
      shortwave_radiation: sw,
      direct_radiation: dir,
      diffuse_radiation: diff,
      temperature_2m: temps,
      cloud_cover: clouds,
    },
  };
}

test('parseMeritAllIndiaHtml parses Indian-formatted MW telemetry accurately', () => {
  assert.equal(parseIndianNumber('2,24,261'), 224261);
  const parsed = parseMeritAllIndiaHtml(SAMPLE_MERIT_HTML);
  assert.ok(parsed);
  assert.equal(parsed.demandMetMw, 224261);
  assert.equal(parsed.renewableMw, 90713);
  assert.equal(parsed.storageMw, 464);
  assert.equal(parsed.renewableSharePct, 40.4);
});

test('IndiaSolarService caches responses and falls back cleanly across real endpoints', async () => {
  let fetchCalls = 0;
  let failPrimaryOpenMeteo = false;

  const mockFetch = async (url) => {
    fetchCalls += 1;
    if (url.includes('meritindia.in')) {
      return { ok: true, text: async () => SAMPLE_MERIT_HTML };
    }
    if (url.includes('api.open-meteo.com') && !url.includes('satellite_radiation_seamless') && failPrimaryOpenMeteo) {
      return { ok: false, status: 503 };
    }
    return { ok: true, json: async () => makeSampleOpenMeteoJson({ irradiance: 710, temp: 27.2, cloud: 4 }) };
  };

  const svc = new IndiaSolarService({ cacheTtlMs: 60_000, fetchImpl: mockFetch });
  const snap1 = await svc.getLiveSnapshot();
  const snap2 = await svc.getLiveSnapshot();

  assert.equal(fetchCalls, 2, 'MERIT + Open-Meteo fetched once and served from TTL cache on second call');
  assert.equal(snap1.merit.renewableMw, 90713);
  assert.equal(snap1.openMeteo.current.irradianceWm2, 710);
  assert.equal(snap2.fetchedAt, snap1.fetchedAt);

  // Force refresh with primary Open-Meteo down -> falls back to satellite_radiation_seamless
  failPrimaryOpenMeteo = true;
  const snapFallback = await svc.getLiveSnapshot({ forceRefresh: true });
  assert.equal(snapFallback.provider, 'grid-india-merit+open-meteo-satellite-seamless');

  // If Open-Meteo fails completely, falls back proportionally to Grid-India MERIT
  const meritOnlySvc = new IndiaSolarService({
    fetchImpl: async (url) => {
      if (url.includes('meritindia.in')) return { ok: true, text: async () => SAMPLE_MERIT_HTML };
      throw new Error('Open-Meteo unreachable');
    },
  });
  const meritOnlySnap = await meritOnlySvc.getLiveSnapshot();
  assert.equal(meritOnlySnap.provider, 'grid-india-merit');
  const noonCond = meritOnlySvc.resolveConditionsForMinute(720);
  assert.ok(noonCond.irradianceWm2 > 300);
  assert.equal(noonCond.meritRenewableMw, 90713);
});

test('Live India baseline integrates with simulator and preserves all weather/fault modifiers', async () => {
  const mockIndiaSvc = new IndiaSolarService({
    fetchImpl: async (url) => {
      if (url.includes('meritindia.in')) return { ok: true, text: async () => SAMPLE_MERIT_HTML };
      return { ok: true, json: async () => makeSampleOpenMeteoJson({ irradiance: 780, temp: 26.5, cloud: 0 }) };
    },
  });

  const { app, store, simulatorManager } = await createApp({
    NODE_ENV: 'test',
    JWT_SECRET: TEST_SECRET,
    SQLITE_PATH: ':memory:',
    MONGO_URI: '',
    SEED_DEMO_USER: 'true',
    indiaSolarService: mockIndiaSvc,
    apiRateMax: 1000,
    authRateMax: 100,
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.indiaSolarActive, true);

    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'demo@ecoshakti.local', password: 'EcoDemo2026!' }),
    }).then((r) => r.json());

    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` };

    // Jump to 12:30 under default 'clear' -> uses live India baseline
    const liveNoon = await fetch(`${baseUrl}/api/telemetry/simulator`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ jumpToTime: '12:30', weather: 'clear', faultCode: 'none' }),
    }).then((r) => r.json());

    assert.equal(liveNoon.frame.source, 'india-live');
    assert.ok(liveNoon.indiaTelemetry);
    assert.equal(liveNoon.indiaTelemetry.meritRenewableMw, 90713);
    assert.ok(liveNoon.frame.generationW > 2000);

    // Apply 'overcast' weather modifier on top of live India baseline
    const overcastMod = await fetch(`${baseUrl}/api/telemetry/simulator`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ weather: 'overcast' }),
    }).then((r) => r.json());

    assert.equal(overcastMod.frame.source, 'india-live+modifier');
    assert.ok(overcastMod.frame.generationW < liveNoon.frame.generationW * 0.5);

    // Apply 'pv_soiling_fault' modifier on top of live India baseline
    const faultMod = await fetch(`${baseUrl}/api/telemetry/simulator`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ weather: 'clear', faultCode: 'pv_soiling_fault' }),
    }).then((r) => r.json());

    assert.equal(faultMod.frame.source, 'india-live+modifier');
    assert.equal(faultMod.frame.isAnomaly, true);
    assert.ok(faultMod.frame.stringB_W < faultMod.frame.stringA_W * 0.45);
  } finally {
    simulatorManager.stopAll();
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  }
});
