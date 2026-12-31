const test = require('node:test');
const assert = require('node:assert/strict');
const { computeSurvivalRuntime, formatDuration } = require('../services/survivalRuntimeService');

test('formatDuration formats minutes and hours cleanly', () => {
  assert.equal(formatDuration(0), '0m');
  assert.equal(formatDuration(0.5), '30m');
  assert.equal(formatDuration(2), '2h');
  assert.equal(formatDuration(2.25), '2h 15m');
});

test('computeSurvivalRuntime calculates backup gain from shedding non-essential loads', () => {
  const res = computeSurvivalRuntime({
    batterySoc: 70,
    batteryCapacityWh: 10000,
    batteryMinSoc: 10,
    baseLoadW: 200,
    activeAppliances: [
      { id: '1', name: 'Fridge', power: 200, priority: 'essential', isOn: true },
      { id: '2', name: 'AC', power: 1600, priority: 'sheddable', isOn: true },
    ],
    currentMinuteOfDay: 1380, // 23:00 (7h to sunrise)
  });

  // Usable: (60% of 10000) * 0.95 = 5700 Wh
  assert.equal(res.usableEnergyKwh, 5.7);
  assert.equal(res.currentLoadW, 2000);
  assert.equal(res.essentialOnlyLoadW, 400);
  assert.equal(res.sheddableActiveLoadW, 1600);
  assert.ok(res.essentialRuntimeHours > res.currentRuntimeHours);
  assert.ok(res.hoursGained > 11);
  assert.equal(res.survivesCurrentToSunrise, false);
  assert.equal(res.survivesEssentialToSunrise, true);
  assert.equal(res.statusLevel, 'caution');
});

test('computeSurvivalRuntime flags critical when usable energy cannot reach sunrise', () => {
  const res = computeSurvivalRuntime({
    batterySoc: 12,
    batteryCapacityWh: 10000,
    batteryMinSoc: 10,
    baseLoadW: 200,
    activeAppliances: [{ id: '1', name: 'Fridge', power: 200, priority: 'essential', isOn: true }],
    currentMinuteOfDay: 1320, // 22:00 (8h to sunrise)
  });

  assert.equal(res.statusLevel, 'critical');
  assert.equal(res.survivesEssentialToSunrise, false);
});
