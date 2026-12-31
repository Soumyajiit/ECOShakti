const test = require('node:test');
const assert = require('node:assert/strict');
const { computeReserveAdvisory } = require('../services/predictiveReserveService');

function makeHourlyForecast({ irradiance = 600, temp = 30, cloud = 10, rain = 0, gust = 14, code = 0 } = {}) {
  return Array.from({ length: 24 }, (_, hour) => ({
    hour,
    irradianceWm2: hour >= 7 && hour <= 17 ? irradiance : 0,
    ambientTempC: temp,
    cloudCoverPct: cloud,
    precipitationMm: rain,
    windGustKmh: gust,
    weatherCode: code,
  }));
}

test('calm sunny forecast produces low outage risk and normal 10% reserve', () => {
  const advisory = computeReserveAdvisory({
    tomorrowHours: makeHourlyForecast({ irradiance: 750, temp: 31, cloud: 5, rain: 0, gust: 12, code: 0 }),
    tomorrowDate: '2027-01-01',
    profile: { pvRatedWatts: 4000, batteryCapacityWh: 10000, batteryMinSoc: 10, tariffImportPerKwh: 6.5 },
    dailyAvgLoadKwh: 12,
  });

  assert.equal(advisory.available, true);
  assert.equal(advisory.riskLevel, 'low');
  assert.ok(advisory.outageRiskPct < 28);
  assert.equal(advisory.recommendedReserveSoc, 10);
  assert.ok(advisory.tomorrowSolarKwh > 20);
});

test('severe thunderstorm and wind gusts trigger high risk and elevated reserve recommendation', () => {
  const forecast = makeHourlyForecast({ irradiance: 150, temp: 29, cloud: 90, rain: 3.5, gust: 68, code: 95 });
  const advisory = computeReserveAdvisory({
    tomorrowHours: forecast,
    tomorrowDate: '2027-07-15',
    profile: { pvRatedWatts: 4000, batteryCapacityWh: 10000, batteryMinSoc: 10, tariffImportPerKwh: 6.5 },
    dailyAvgLoadKwh: 14,
  });

  assert.equal(advisory.available, true);
  assert.equal(advisory.riskLevel, 'high');
  assert.ok(advisory.outageRiskPct >= 55);
  assert.ok(advisory.recommendedReserveSoc >= 55);
  assert.ok(advisory.factors.some((f) => f.label === 'Thunderstorm Activity'));
  assert.ok(advisory.factors.some((f) => f.label === 'Severe Wind Gusts'));
});

test('unavailable forecast falls back safely to current user reserve', () => {
  const advisory = computeReserveAdvisory({
    tomorrowHours: [],
    todayHours: [],
    profile: { pvRatedWatts: 4000, batteryCapacityWh: 10000, batteryMinSoc: 25 },
  });

  assert.equal(advisory.available, false);
  assert.equal(advisory.recommendedReserveSoc, 25);
  assert.equal(advisory.riskLevel, 'low');
});

test('larger PV array scales tomorrow solar forecast proportionally', () => {
  const hours = makeHourlyForecast({ irradiance: 600, temp: 28, cloud: 10 });
  const small = computeReserveAdvisory({ tomorrowHours: hours, profile: { pvRatedWatts: 4000 }, dailyAvgLoadKwh: 10 });
  const large = computeReserveAdvisory({ tomorrowHours: hours, profile: { pvRatedWatts: 8000 }, dailyAvgLoadKwh: 10 });

  assert.ok(Math.abs(large.tomorrowSolarKwh / small.tomorrowSolarKwh - 2) < 0.05);
});
