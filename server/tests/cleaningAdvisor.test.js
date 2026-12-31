const test = require('node:test');
const assert = require('node:assert/strict');
const { computeCleaningAdvisory } = require('../services/cleaningAdvisorService');

test('dry weather with soiling fault recommends cleaning now with rupee loss estimate', () => {
  const res = computeCleaningAdvisory({
    frame: { stringA_W: 1600, stringB_W: 600, sunlightPct: 80, generationW: 2100 },
    faultCode: 'pv_soiling_fault',
    tomorrowHours: [{ precipitationMm: 0 }, { precipitationMm: 0 }],
    profile: { pvRatedWatts: 4000, tariffImportPerKwh: 6.5 },
  });

  assert.equal(res.verdict, 'clean_now');
  assert.ok(res.estimatedLossPct >= 25);
  assert.ok(res.dailyLossInr > 0);
  assert.equal(res.rainExpectedSoon, false);
});

test('upcoming rain with soiling fault advises waiting for natural rinse', () => {
  const res = computeCleaningAdvisory({
    frame: { stringA_W: 1600, stringB_W: 600, sunlightPct: 80, generationW: 2100 },
    faultCode: 'pv_soiling_fault',
    tomorrowHours: [{ precipitationMm: 2.5 }, { precipitationMm: 1.5 }],
    profile: { pvRatedWatts: 4000, tariffImportPerKwh: 6.5 },
  });

  assert.equal(res.verdict, 'wait_for_rain');
  assert.equal(res.rainExpectedSoon, true);
  assert.ok(res.rainExpectedMm >= 4);
});

test('balanced strings with no fault reports optimal performance', () => {
  const res = computeCleaningAdvisory({
    frame: { stringA_W: 1500, stringB_W: 1485, sunlightPct: 80, generationW: 2850 },
    faultCode: 'none',
    tomorrowHours: [{ precipitationMm: 0 }],
    profile: { pvRatedWatts: 4000, tariffImportPerKwh: 6.5 },
  });

  assert.equal(res.verdict, 'optimal');
  assert.equal(res.estimatedLossPct, 0);
});
