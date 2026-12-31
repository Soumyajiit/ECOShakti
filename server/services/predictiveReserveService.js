/**
 * Weather-Aware Predictive Energy Reserve Engine (Phase 1)
 *
 * Uses the next-day hourly weather forecast (wind gusts, precipitation, WMO storm codes,
 * peak ambient temperature, and solar irradiance) combined with the user's own PV rating,
 * battery capacity, and daily consumption to estimate grid outage probability and recommend
 * a dynamic minimum battery reserve SoC.
 */

const SEVERE_THUNDERSTORM_CODES = new Set([95, 96, 99]);
const HEAVY_RAIN_CODES = new Set([65, 67, 81, 82]);
const MODERATE_RAIN_CODES = new Set([55, 61, 63, 80]);

function estimateDailySolarKwh(hours, pvRatedWatts) {
  if (!Array.isArray(hours) || hours.length === 0) return 0;
  const ratedKw = Math.max(0.5, Number(pvRatedWatts || 4000) / 1000);
  let totalKwh = 0;

  for (const h of hours) {
    const irr = Math.max(0, Number(h.irradianceWm2 || 0));
    const ambient = Number(h.ambientTempC ?? 28);
    const effectiveRatio = Math.min(1.05, irr / 1000);
    const panelTempC = ambient + 27 * Math.min(1, effectiveRatio);
    const thermalDerate = Math.max(0.75, 1 - Math.max(0, panelTempC - 25) * 0.004);
    const systemEff = 0.9; // inverter + cabling efficiency
    totalKwh += ratedKw * effectiveRatio * thermalDerate * systemEff;
  }

  return Number(totalKwh.toFixed(2));
}

function computeReserveAdvisory({
  tomorrowHours = [],
  todayHours = [],
  tomorrowDate = null,
  profile = {},
  dailyAvgLoadKwh = 10.0,
  siteName = 'Bhadla Solar Park, Rajasthan',
  provider = 'forecast',
  fetchedAt = null,
} = {}) {
  const pvRatedWatts = Number(profile.pvRatedWatts || 4000);
  const batteryCapacityWh = Number(profile.batteryCapacityWh || 10000);
  const currentReserveSoc = Number(profile.batteryMinSoc ?? 10);
  const tariffImportPerKwh = Number(profile.tariffImportPerKwh ?? 6.5);

  const forecast = Array.isArray(tomorrowHours) && tomorrowHours.length > 0 ? tomorrowHours : todayHours;
  const hasRealForecast = forecast.length > 0;

  if (!hasRealForecast) {
    return {
      available: false,
      forecastDate: tomorrowDate,
      siteName,
      provider: 'unavailable',
      fetchedAt,
      outageRiskPct: 0,
      riskLevel: 'low',
      currentReserveSoc,
      recommendedReserveSoc: currentReserveSoc,
      deltaSoc: 0,
      action: 'Forecast Unavailable',
      summary: 'Live 48-hour forecast is temporarily unavailable. Keeping your current reserve setting.',
      tomorrowSolarKwh: null,
      expectedLoadKwh: Number(dailyAvgLoadKwh.toFixed(2)),
      solarDeficitPct: 0,
      metrics: {
        peakWindGustKmh: 0,
        totalRainMm: 0,
        maxTempC: 0,
        avgCloudPct: 0,
        thunderstormHours: 0,
      },
      factors: [],
    };
  }

  const peakWindGustKmh = Number(Math.max(...forecast.map((h) => Number(h.windGustKmh || 0))).toFixed(1));
  const totalRainMm = Number(forecast.reduce((sum, h) => sum + Number(h.precipitationMm || 0), 0).toFixed(1));
  const maxTempC = Number(Math.max(...forecast.map((h) => Number(h.ambientTempC ?? 26))).toFixed(1));
  const avgCloudPct = Math.round(
    forecast.reduce((sum, h) => sum + Number(h.cloudCoverPct || 0), 0) / Math.max(1, forecast.length)
  );
  const thunderstormHours = forecast.filter((h) => SEVERE_THUNDERSTORM_CODES.has(Number(h.weatherCode || 0))).length;
  const heavyRainHours = forecast.filter((h) => HEAVY_RAIN_CODES.has(Number(h.weatherCode || 0))).length;
  const modRainHours = forecast.filter((h) => MODERATE_RAIN_CODES.has(Number(h.weatherCode || 0))).length;

  // Explainable weighted outage risk score (0 - 95%)
  let riskScore = 8; // baseline urban/rural feeder trip chance
  const factors = [];

  if (thunderstormHours > 0) {
    const add = Math.min(38, 22 + thunderstormHours * 5);
    riskScore += add;
    factors.push({
      label: 'Thunderstorm Activity',
      detail: `${thunderstormHours} hour(s) of lightning/squall forecast`,
      impact: 'high',
    });
  } else if (heavyRainHours > 0) {
    const add = Math.min(24, 14 + heavyRainHours * 3);
    riskScore += add;
    factors.push({
      label: 'Heavy Rain Forecast',
      detail: `${heavyRainHours} hour(s) of heavy showers (${totalRainMm} mm total)`,
      impact: 'medium',
    });
  } else if (modRainHours > 0 || totalRainMm >= 5) {
    riskScore += 10;
    factors.push({
      label: 'Moderate Rain',
      detail: `${totalRainMm} mm rainfall expected`,
      impact: 'low',
    });
  }

  if (peakWindGustKmh >= 60) {
    riskScore += 28;
    factors.push({
      label: 'Severe Wind Gusts',
      detail: `Peak ${peakWindGustKmh} km/h — high feeder/tree-fall outage risk`,
      impact: 'high',
    });
  } else if (peakWindGustKmh >= 40) {
    riskScore += 15;
    factors.push({
      label: 'Strong Wind Gusts',
      detail: `Peak ${peakWindGustKmh} km/h — moderate overhead line trip risk`,
      impact: 'medium',
    });
  }

  if (maxTempC >= 43) {
    riskScore += 18;
    factors.push({
      label: 'Extreme Heatwave Grid Stress',
      detail: `Peak ${maxTempC} °C — elevated evening AC load & brownout risk`,
      impact: 'high',
    });
  } else if (maxTempC >= 39) {
    riskScore += 9;
    factors.push({
      label: 'High Ambient Heat',
      detail: `Peak ${maxTempC} °C — mild transformer overload risk`,
      impact: 'medium',
    });
  }

  const tomorrowSolarKwh = estimateDailySolarKwh(forecast, pvRatedWatts);
  const safeDailyLoadKwh = Math.max(2, Number(dailyAvgLoadKwh || 10));
  const solarCoveragePct = Math.round((tomorrowSolarKwh / safeDailyLoadKwh) * 100);
  const solarDeficitPct = Math.max(0, 100 - solarCoveragePct);

  if (solarDeficitPct >= 40 || avgCloudPct >= 75) {
    riskScore += 8;
    factors.push({
      label: 'Low Recharge Potential',
      detail: `Forecast ${tomorrowSolarKwh} kWh vs ${safeDailyLoadKwh.toFixed(1)} kWh typical load (${avgCloudPct}% cloud cover)`,
      impact: 'medium',
    });
  }

  if (factors.length === 0) {
    factors.push({
      label: 'Clear & Stable Grid Conditions',
      detail: `Peak wind ${peakWindGustKmh} km/h, ${totalRainMm} mm rain, ${maxTempC} °C peak`,
      impact: 'low',
    });
  }

  const outageRiskPct = Math.min(95, Math.max(5, Math.round(riskScore)));
  const riskLevel = outageRiskPct >= 55 ? 'high' : outageRiskPct >= 28 ? 'moderate' : 'low';

  // Map risk + solar deficit to a practical dynamic batteryMinSoc target (10% - 80%)
  let recommendedReserveSoc = 10;
  if (riskLevel === 'high') {
    recommendedReserveSoc = Math.min(80, Math.round((55 + (outageRiskPct - 55) * 0.55 + solarDeficitPct * 0.12) / 5) * 5);
  } else if (riskLevel === 'moderate') {
    recommendedReserveSoc = Math.min(60, Math.round((25 + (outageRiskPct - 28) * 0.7 + solarDeficitPct * 0.15) / 5) * 5);
  } else if (solarDeficitPct >= 30) {
    recommendedReserveSoc = 25;
  } else {
    recommendedReserveSoc = 10;
  }

  const batteryKwh = batteryCapacityWh / 1000;
  const reserveKwh = Number(((recommendedReserveSoc / 100) * batteryKwh).toFixed(2));
  const deltaSoc = recommendedReserveSoc - currentReserveSoc;
  const action =
    riskLevel === 'high'
      ? 'Storm Reserve Recommended'
      : riskLevel === 'moderate'
      ? 'Save Extra Reserve'
      : 'Normal Operation';

  const summary =
    riskLevel === 'high'
      ? `High outage risk (${outageRiskPct}%) forecast tomorrow. Hold ${recommendedReserveSoc}% SoC (${reserveKwh} kWh) overnight so essential loads stay powered if the grid trips.`
      : riskLevel === 'moderate'
      ? `Moderate weather risk (${outageRiskPct}%) with ${tomorrowSolarKwh} kWh expected solar. Keeping ${recommendedReserveSoc}% SoC (${reserveKwh} kWh) provides a safe backup buffer.`
      : `Stable forecast (${outageRiskPct}% outage risk) with ${tomorrowSolarKwh} kWh solar expected. Use energy normally and keep standard ${recommendedReserveSoc}% reserve (save up to ₹${Number(
          (tomorrowSolarKwh * tariffImportPerKwh).toFixed(0)
        )} tomorrow).`;

  return {
    available: true,
    forecastDate: tomorrowDate,
    siteName,
    provider,
    fetchedAt,
    outageRiskPct,
    riskLevel,
    currentReserveSoc,
    recommendedReserveSoc,
    reserveKwh,
    deltaSoc,
    action,
    summary,
    tomorrowSolarKwh,
    expectedLoadKwh: Number(safeDailyLoadKwh.toFixed(2)),
    solarDeficitPct,
    metrics: {
      peakWindGustKmh,
      totalRainMm,
      maxTempC,
      avgCloudPct,
      thunderstormHours,
    },
    factors,
  };
}

module.exports = { computeReserveAdvisory, estimateDailySolarKwh };
