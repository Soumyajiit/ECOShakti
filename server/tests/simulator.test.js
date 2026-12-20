const test = require('node:test');
const assert = require('node:assert/strict');
const { MicrogridSimulator, SYSTEM_SPECS } = require('../services/simulator');

test('nighttime solar generation is zero and battery discharges to serve load', () => {
  const sim = new MicrogridSimulator();
  const { frame } = sim.stepPhysics({
    minuteOfDay: 120, // 02:00 AM
    dtMinutes: 30,
    weather: 'clear',
    faultCode: 'none',
    applianceLoadW: 300,
    batterySoc: 70,
    cloudFactor: 0.96,
  });

  assert.equal(frame.generationW, 0);
  assert.equal(frame.pvVoltageV, 0);
  assert.equal(frame.irradianceWm2, 0);
  assert.ok(frame.batteryPowerW < 0, 'battery should discharge at night');
  assert.equal(frame.batteryStatus, 'Discharging');
  assert.ok(frame.batterySoc < 70, 'battery SoC should decrease');
});

test('solar noon clear sky produces realistic PV output and charges battery', () => {
  const sim = new MicrogridSimulator();
  const { frame } = sim.stepPhysics({
    minuteOfDay: 735, // 12:15 PM
    dtMinutes: 15,
    weather: 'clear',
    faultCode: 'none',
    applianceLoadW: 400,
    batterySoc: 50,
    cloudFactor: 0.98,
  });

  assert.ok(frame.generationW > 2600 && frame.generationW <= SYSTEM_SPECS.pvRatedWatts);
  assert.ok(Math.abs(frame.stringA_W - frame.stringB_W) < 40, 'healthy strings should be balanced');
  assert.ok(frame.batteryPowerW > 0, 'surplus solar should charge battery');
  assert.equal(frame.batteryStatus, 'Charging');
  assert.equal(frame.isAnomaly, false);
});

test('pv_soiling_fault degrades String B and flags anomaly', () => {
  const sim = new MicrogridSimulator();
  const { frame } = sim.stepPhysics({
    minuteOfDay: 720,
    dtMinutes: 10,
    weather: 'clear',
    faultCode: 'pv_soiling_fault',
    applianceLoadW: 300,
    batterySoc: 60,
    cloudFactor: 0.97,
  });

  assert.ok(frame.stringB_W < frame.stringA_W * 0.45);
  assert.equal(frame.isAnomaly, true);
});

test('grid_outage forces zero grid voltage, frequency, and power', () => {
  const sim = new MicrogridSimulator();
  const { frame } = sim.stepPhysics({
    minuteOfDay: 1200,
    dtMinutes: 10,
    weather: 'clear',
    faultCode: 'grid_outage',
    applianceLoadW: 600,
    batterySoc: 55,
    cloudFactor: 0.95,
  });

  assert.equal(frame.gridVoltageV, 0);
  assert.equal(frame.gridFreqHz, 0);
  assert.equal(frame.gridPowerW, 0);
  assert.equal(frame.gridStatus, 'Islanded');
  assert.equal(frame.isAnomaly, true);
});

test('battery SoC remains clamped between reserve minimum and 100%', () => {
  const sim = new MicrogridSimulator();
  const discharged = sim.stepPhysics({
    minuteOfDay: 60,
    dtMinutes: 600,
    weather: 'clear',
    faultCode: 'none',
    applianceLoadW: 3000,
    batterySoc: 12,
    cloudFactor: 0.95,
  });
  assert.ok(discharged.frame.batterySoc >= SYSTEM_SPECS.batteryMinSoc);

  const charged = sim.stepPhysics({
    minuteOfDay: 720,
    dtMinutes: 600,
    weather: 'clear',
    faultCode: 'none',
    applianceLoadW: 0,
    batterySoc: 98,
    cloudFactor: 1.0,
  });
  assert.ok(charged.frame.batterySoc <= 100);
});
