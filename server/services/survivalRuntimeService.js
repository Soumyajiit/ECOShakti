/**
 * Outage Survival Runtime Predictor
 *
 * Calculates real-time battery backup duration at current load vs. essential-only load
 * (when non-essential / sheddable appliances are turned off), using each user's live SoC,
 * battery capacity, reserve floor, and active appliance schedule.
 */

const DISCHARGE_EFFICIENCY = 0.95;

function formatDuration(hours) {
  if (!Number.isFinite(hours) || hours <= 0) return '0m';
  if (hours >= 99.5) return '99h+';
  const totalMinutes = Math.round(hours * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function computeSurvivalRuntime({
  batterySoc = 75,
  batteryCapacityWh = 10000,
  batteryMinSoc = 10,
  baseLoadW = 180,
  activeAppliances = [],
  currentMinuteOfDay = 0,
  solarGenerationW = 0,
} = {}) {
  const safeCapacityWh = Math.max(1000, Number(batteryCapacityWh || 10000));
  const safeSoc = Math.max(0, Math.min(100, Number(batterySoc ?? 75)));
  const safeReserveSoc = Math.max(0, Math.min(95, Number(batteryMinSoc ?? 10)));
  const safeBaseW = Math.max(50, Number(baseLoadW || 180));

  const usableEnergyWh = Math.max(0, ((safeSoc - safeReserveSoc) / 100) * safeCapacityWh) * DISCHARGE_EFFICIENCY;
  const usableEnergyKwh = Number((usableEnergyWh / 1000).toFixed(2));

  const essentialApps = [];
  const sheddableApps = [];
  let essentialApplianceW = 0;
  let sheddableApplianceW = 0;

  for (const app of activeAppliances) {
    if (!app.isOn) continue;
    const p = Math.max(0, Number(app.power || 0));
    if (app.priority === 'essential') {
      essentialApps.push({ id: app.id, name: app.name, power: p });
      essentialApplianceW += p;
    } else {
      sheddableApps.push({ id: app.id, name: app.name, power: p });
      sheddableApplianceW += p;
    }
  }

  const currentLoadW = Math.round(safeBaseW + essentialApplianceW + sheddableApplianceW);
  const essentialOnlyLoadW = Math.round(safeBaseW + essentialApplianceW);

  // If live solar covers part of the load, factor net drain conservatively for current load estimate
  const netCurrentDrainW = Math.max(1, currentLoadW);
  const netEssentialDrainW = Math.max(1, essentialOnlyLoadW);

  const currentRuntimeHours = Number((usableEnergyWh / netCurrentDrainW).toFixed(2));
  const essentialRuntimeHours = Number((usableEnergyWh / netEssentialDrainW).toFixed(2));
  const hoursGained = Number(Math.max(0, essentialRuntimeHours - currentRuntimeHours).toFixed(2));

  // Estimate hours until next sunrise (06:00 local time = minute 360)
  const sunriseMin = 360;
  const normMin = ((Number(currentMinuteOfDay) % 1440) + 1440) % 1440;
  const isNight = normMin < sunriseMin || normMin >= 1095;
  const minutesToSunrise = isNight
    ? normMin >= 1095
      ? 1440 - normMin + sunriseMin
      : sunriseMin - normMin
    : 0;
  const hoursToSunrise = Number((minutesToSunrise / 60).toFixed(1));

  const survivesCurrentToSunrise = !isNight || currentRuntimeHours >= hoursToSunrise;
  const survivesEssentialToSunrise = !isNight || essentialRuntimeHours >= hoursToSunrise;

  const statusLevel =
    usableEnergyWh <= 100 || (isNight && !survivesEssentialToSunrise)
      ? 'critical'
      : sheddableApplianceW > 0 && isNight && !survivesCurrentToSunrise
      ? 'caution'
      : 'safe';

  return {
    batterySoc: safeSoc,
    batteryMinSoc: safeReserveSoc,
    usableEnergyKwh,
    totalCapacityKwh: Number((safeCapacityWh / 1000).toFixed(1)),
    baseLoadW: safeBaseW,
    currentLoadW,
    essentialOnlyLoadW,
    sheddableActiveLoadW: sheddableApplianceW,
    currentRuntimeHours,
    currentRuntimeLabel: formatDuration(currentRuntimeHours),
    essentialRuntimeHours,
    essentialRuntimeLabel: formatDuration(essentialRuntimeHours),
    hoursGained,
    hoursGainedLabel: hoursGained > 0.05 ? `+${formatDuration(hoursGained)}` : '0m',
    isNight,
    hoursToSunrise,
    survivesCurrentToSunrise,
    survivesEssentialToSunrise,
    solarOffsetActive: solarGenerationW > 50,
    statusLevel,
    sheddableActiveApps: sheddableApps,
    essentialActiveApps: essentialApps,
  };
}

module.exports = { computeSurvivalRuntime, formatDuration };
