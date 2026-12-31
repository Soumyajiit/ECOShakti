/**
 * Soiling & Rain-Aware Panel Cleaning Advisor
 *
 * Detects PV string imbalance / dust-loss against expected output and checks
 * upcoming rain forecast to tell operators whether cleaning panels today saves money
 * or whether waiting for rain is smarter.
 */

function computeCleaningAdvisory({
  frame = null,
  faultCode = 'none',
  tomorrowHours = [],
  todayHours = [],
  dailySummaries = [],
  profile = {},
  siteName = 'Bhadla Solar Park, Rajasthan',
} = {}) {
  const pvRatedWatts = Number(profile.pvRatedWatts || 4000);
  const tariffImportPerKwh = Number(profile.tariffImportPerKwh ?? 6.5);
  const peakSunHoursRef = 4.5; // Conservative Indian rooftop average for daily loss estimate

  const stringA = Number(frame?.stringA_W || 0);
  const stringB = Number(frame?.stringB_W || 0);
  const sunlightPct = Number(frame?.sunlightPct || 0);
  const generationW = Number(frame?.generationW || 0);

  const upcomingHours = [
    ...(Array.isArray(todayHours) ? todayHours.slice(-6) : []),
    ...(Array.isArray(tomorrowHours) ? tomorrowHours : []),
  ];
  const rainExpectedMm = Number(
    upcomingHours.reduce((sum, h) => sum + Number(h.precipitationMm || 0), 0).toFixed(1)
  );
  const maxRainHourMm = upcomingHours.length
    ? Number(Math.max(...upcomingHours.map((h) => Number(h.precipitationMm || 0))).toFixed(1))
    : 0;
  const rainExpectedSoon = rainExpectedMm >= 2.0 || maxRainHourMm >= 1.5;

  // Estimate soiling loss % from live string imbalance or fault state,
  // falling back to recent multi-day yield check at night.
  let estimatedLossPct = 0;
  let detectionSource = 'clear-sky-baseline';

  if (faultCode === 'pv_soiling_fault') {
    if (stringA > 50) {
      const imbalanceRatio = Math.max(0, 1 - stringB / stringA);
      // Total array loss is half the single-string drop
      estimatedLossPct = Math.round(imbalanceRatio * 50);
    } else {
      estimatedLossPct = 31;
    }
    detectionSource = 'string-imbalance';
  } else if (sunlightPct >= 15 && stringA > 150) {
    const imbalanceRatio = Math.max(0, 1 - stringB / stringA);
    if (imbalanceRatio >= 0.12) {
      estimatedLossPct = Math.round(imbalanceRatio * 50);
      detectionSource = 'string-imbalance';
    } else {
      const expectedArrayW = pvRatedWatts * (sunlightPct / 100) * 0.85;
      if (expectedArrayW > 100 && generationW < expectedArrayW * 0.9) {
        estimatedLossPct = Math.min(45, Math.round((1 - generationW / expectedArrayW) * 100));
        detectionSource = 'irradiance-gap';
      }
    }
  } else if (Array.isArray(dailySummaries) && dailySummaries.length > 0) {
    // At night, check average specific yield (kWh / kWp) on clear days if available
    const clearDays = dailySummaries.filter((d) =>
      String(d.weather || '').toLowerCase().includes('clear')
    );
    const sample = clearDays.length > 0 ? clearDays : dailySummaries.slice(0, 3);
    const avgKwh = sample.reduce((sum, d) => sum + Number(d.totalGeneration || 0), 0) / sample.length;
    const expectedClearKwh = (pvRatedWatts / 1000) * 4.6;
    if (clearDays.length > 0 && expectedClearKwh > 0 && avgKwh < expectedClearKwh * 0.85) {
      estimatedLossPct = Math.min(35, Math.round((1 - avgKwh / expectedClearKwh) * 100));
      detectionSource = 'historical-yield';
    }
  }

  estimatedLossPct = Math.max(0, Math.min(60, estimatedLossPct));
  const dailyLossKwh = Number((((pvRatedWatts / 1000) * peakSunHoursRef * estimatedLossPct) / 100).toFixed(2));
  const dailyLossInr = Number((dailyLossKwh * tariffImportPerKwh).toFixed(0));
  const monthlyLossInr = Math.round(dailyLossInr * 30);

  let verdict = 'optimal';
  let headline = 'Panels Performing Cleanly';
  let summary = `No significant dust or shading loss detected for ${siteName}. Routine check in 2 weeks is sufficient.`;

  if (estimatedLossPct >= 15 && rainExpectedSoon) {
    verdict = 'wait_for_rain';
    headline = 'Skip Manual Cleaning — Rain Expected';
    summary = `Estimated ~${estimatedLossPct}% output loss (~₹${dailyLossInr}/day), but ${rainExpectedMm} mm of rain is forecast soon. Let natural rainfall rinse the array first, then recheck.`;
  } else if (estimatedLossPct >= 15) {
    verdict = 'clean_now';
    headline = 'Clean Panels Today';
    summary = `Detected ~${estimatedLossPct}% output drop (~${dailyLossKwh} kWh/day, costing ₹${dailyLossInr}/day or ~₹${monthlyLossInr}/month) with dry weather forecast (${rainExpectedMm} mm rain). Cleaning with soft water in early morning will recover peak output.`;
  } else if (estimatedLossPct >= 8) {
    verdict = rainExpectedSoon ? 'wait_for_rain' : 'monitor';
    headline = rainExpectedSoon ? 'Mild Dust — Rain Will Rinse Soon' : 'Mild Soiling Detected';
    summary = rainExpectedSoon
      ? `Minor ~${estimatedLossPct}% dip (~₹${dailyLossInr}/day). Upcoming rain (${rainExpectedMm} mm) should clear most dust naturally.`
      : `Mild ~${estimatedLossPct}% dip (~₹${dailyLossInr}/day). Keep monitoring — cleaning becomes cost-effective once losses pass 15%.`;
  }

  return {
    verdict,
    headline,
    summary,
    estimatedLossPct,
    dailyLossKwh,
    dailyLossInr,
    monthlyLossInr,
    rainExpectedMm,
    rainExpectedSoon,
    detectionSource,
    stringA_W: Math.round(stringA),
    stringB_W: Math.round(stringB),
    siteName,
  };
}

module.exports = { computeCleaningAdvisory };
