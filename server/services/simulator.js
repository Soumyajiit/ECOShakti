const EventEmitter = require('node:events');

const SYSTEM_SPECS = Object.freeze({
  siteName: 'ECOShakti Rooftop Microgrid (4.0 kWp / 10 kWh)',
  pvRatedWatts: 4000,
  stringRatedWatts: 2000,
  batteryCapacityWh: 10000,
  batteryMinSoc: 10,
  batteryMaxChargeW: 3000,
  batteryMaxDischargeW: 3500,
  inverterRatedVA: 5000,
  gridNominalV: 230,
  gridNominalHz: 50.0,
  tariffImportPerKwh: 6.5,
  tariffExportPerKwh: 3.5,
  gridEmissionFactorKgPerKwh: 0.82,
});

const WEATHER_PROFILES = Object.freeze({
  clear: { label: 'Clear Sky', minFactor: 0.94, maxFactor: 1.0, ambientMin: 24, ambientMax: 34, cloudVolatility: 0.015 },
  partly_cloudy: { label: 'Partly Cloudy', minFactor: 0.45, maxFactor: 0.96, ambientMin: 23, ambientMax: 32, cloudVolatility: 0.14 },
  overcast: { label: 'Monsoon Overcast', minFactor: 0.2, maxFactor: 0.38, ambientMin: 22, ambientMax: 27, cloudVolatility: 0.05 },
  heatwave: { label: 'Heatwave Derating', minFactor: 0.9, maxFactor: 0.97, ambientMin: 31, ambientMax: 43, cloudVolatility: 0.01 },
});

const FAULT_SCENARIOS = Object.freeze({
  none: { label: 'Normal Operation', severity: 'optimal' },
  pv_soiling_fault: { label: 'PV String B Degradation', severity: 'warning' },
  inverter_overtemp: { label: 'Inverter Over-Temperature', severity: 'critical' },
  unmonitored_load_spike: { label: 'Phantom Load Spike (+1850 W)', severity: 'warning' },
  bms_cell_imbalance: { label: 'Battery BMS Current Limit', severity: 'warning' },
  grid_outage: { label: 'Utility Grid Outage (Islanded)', severity: 'critical' },
});

function formatHHMM(minuteOfDay) {
  const m = ((Math.floor(minuteOfDay) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function getIstClockParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = Number(map.hour) % 24;
  const minute = Number(map.minute);
  const second = Number(map.second);
  return {
    dateStr: `${map.year}-${map.month}-${map.day}`,
    minuteOfDay: hour * 60 + minute + second / 60,
  };
}

function getLocalDateString(date = new Date()) {
  return getIstClockParts(date).dateStr;
}

function buildSpecs(profile = {}) {
  const pvRatedWatts = Number(profile.pvRatedWatts) || SYSTEM_SPECS.pvRatedWatts;
  const batteryCapacityWh = Number(profile.batteryCapacityWh) || SYSTEM_SPECS.batteryCapacityWh;
  const batteryMinSoc = Number(profile.batteryMinSoc) || SYSTEM_SPECS.batteryMinSoc;
  const inverterRatedVA = Number(profile.inverterRatedVA) || SYSTEM_SPECS.inverterRatedVA;
  const tariffImportPerKwh =
    profile.tariffImportPerKwh !== undefined && Number.isFinite(Number(profile.tariffImportPerKwh))
      ? Number(profile.tariffImportPerKwh)
      : SYSTEM_SPECS.tariffImportPerKwh;
  const tariffExportPerKwh =
    profile.tariffExportPerKwh !== undefined && Number.isFinite(Number(profile.tariffExportPerKwh))
      ? Number(profile.tariffExportPerKwh)
      : SYSTEM_SPECS.tariffExportPerKwh;

  return {
    ...SYSTEM_SPECS,
    siteName: profile.siteName || SYSTEM_SPECS.siteName,
    locationName: profile.locationName || 'Bhadla Solar Park, Rajasthan',
    pvRatedWatts,
    stringRatedWatts: Math.round(pvRatedWatts / 2),
    batteryCapacityWh,
    batteryMinSoc,
    batteryMaxChargeW: Math.round(batteryCapacityWh * 0.3),
    batteryMaxDischargeW: Math.round(batteryCapacityWh * 0.35),
    inverterRatedVA,
    tariffImportPerKwh,
    tariffExportPerKwh,
  };
}

class MicrogridSimulator extends EventEmitter {
  constructor({ store, userId = null, tickIntervalMs = 2000, indiaSolarService = null, specs = null } = {}) {
    super();
    this.store = store;
    this.userId = userId;
    this.tickIntervalMs = tickIntervalMs;
    this.indiaSolarService = indiaSolarService;
    this.specs = buildSpecs(specs || {});
    this.indiaTelemetry = null;
    this.timer = null;
    this._tickPromise = null;

    const istNow = getIstClockParts();
    this.simDate = istNow.dateStr;
    this.simMinuteOfDay = istNow.minuteOfDay;
    this.timeScale = 1;
    this.weather = 'clear';
    this.faultCode = 'none';
    this.isPaused = false;

    this.cloudFactor = 0.97;
    this.batterySoc = 76.0;
    this.lastFrame = null;
    this.todayTotals = {
      generationWh: 0,
      consumptionWh: 0,
      gridImportWh: 0,
      gridExportWh: 0,
      peakGenerationW: 0,
    };
    this.lastSpikeLoggedAt = 0;
  }

  applySpecs(profile = {}) {
    this.specs = buildSpecs(profile);
    if (this.batterySoc < this.specs.batteryMinSoc) {
      this.batterySoc = this.specs.batteryMinSoc;
    }
    return this.specs;
  }

  computeSolarState({
    minuteOfDay,
    weather,
    cloudFactor,
    faultCode,
    seasonalMultiplier = 1.0,
    noise = 0,
    liveConditions = null,
  }) {
    const sunrise = 345;
    const sunset = 1095;
    const profile = WEATHER_PROFILES[weather] || WEATHER_PROFILES.clear;

    const tempPhase = Math.sin(((minuteOfDay - 300) / 1440) * Math.PI * 2);
    let ambientTempC =
      (profile.ambientMin + profile.ambientMax) / 2 +
      ((profile.ambientMax - profile.ambientMin) / 2) * Math.max(-1, Math.min(1, tempPhase));

    let nextCloud = Math.max(
      profile.minFactor,
      Math.min(profile.maxFactor, cloudFactor + noise * profile.cloudVolatility)
    );

    let irradianceWm2 = 0;
    let effectiveRatio = 0;

    if (liveConditions) {
      const liveIrr = Math.max(0, Number(liveConditions.irradianceWm2 ?? 0));
      const liveTemp = Number(liveConditions.ambientTempC ?? ambientTempC);

      if (weather === 'clear') {
        ambientTempC = liveTemp;
        irradianceWm2 = Math.round(liveIrr);
        effectiveRatio = Math.max(0, Math.min(1.05, irradianceWm2 / 1000));
      } else if (weather === 'heatwave') {
        ambientTempC = Math.max(liveTemp + 11, ambientTempC);
        irradianceWm2 = Math.round(liveIrr * nextCloud);
        effectiveRatio = Math.max(0, Math.min(1.05, irradianceWm2 / 1000));
      } else {
        // Partly cloudy or monsoon overcast modifiers previewed on top of live India baseline
        ambientTempC = Math.min(liveTemp, ambientTempC);
        irradianceWm2 = Math.round(liveIrr * nextCloud);
        effectiveRatio = Math.max(0, Math.min(1.05, irradianceWm2 / 1000));
      }

      if (irradianceWm2 <= 5) {
        return {
          nextCloud,
          irradianceWm2: 0,
          sunlightPct: 0,
          ambientTempC: Number(ambientTempC.toFixed(1)),
          panelTempC: Number(ambientTempC.toFixed(1)),
          pvVoltageV: 0,
          pvCurrentA: 0,
          stringA_W: 0,
          stringB_W: 0,
          dcPowerW: 0,
          acGenerationW: 0,
          inverterEfficiencyPct: 0,
          inverterTempC: Number((ambientTempC + 2).toFixed(1)),
        };
      }
    } else {
      if (minuteOfDay <= sunrise || minuteOfDay >= sunset) {
        return {
          irradianceWm2: 0,
          sunlightPct: 0,
          ambientTempC: Number(ambientTempC.toFixed(1)),
          panelTempC: Number(ambientTempC.toFixed(1)),
          pvVoltageV: 0,
          pvCurrentA: 0,
          stringA_W: 0,
          stringB_W: 0,
          dcPowerW: 0,
          acGenerationW: 0,
          inverterEfficiencyPct: 0,
          inverterTempC: Number((ambientTempC + 2).toFixed(1)),
        };
      }

      const solarRatio = Math.sin((Math.PI * (minuteOfDay - sunrise)) / (sunset - sunrise));
      const clearSkyCurve = Math.pow(Math.max(0, solarRatio), 1.35);
      effectiveRatio = Math.max(0, Math.min(1, clearSkyCurve * nextCloud * seasonalMultiplier));
      irradianceWm2 = Math.round(1000 * effectiveRatio);
    }

    const sunlightPct = Math.min(100, Math.round(effectiveRatio * 100));
    const panelTempC = ambientTempC + 27 * Math.min(1, effectiveRatio);
    const thermalDerate = Math.max(0.75, 1 - Math.max(0, panelTempC - 25) * 0.004);

    const idealStringW = this.specs.stringRatedWatts * effectiveRatio * thermalDerate;
    const stringA_W = Math.round(idealStringW);
    const stringB_W = Math.round(
      faultCode === 'pv_soiling_fault' ? idealStringW * 0.38 : idealStringW * 0.99
    );

    const dcPowerW = stringA_W + stringB_W;
    const pvVoltageV = dcPowerW > 20 ? Number((345 + 38 * effectiveRatio - (panelTempC - 25) * 0.35).toFixed(1)) : 0;
    const pvCurrentA = pvVoltageV > 0 ? Number((dcPowerW / pvVoltageV).toFixed(2)) : 0;

    const loadFactor = dcPowerW / this.specs.pvRatedWatts;
    const baseEfficiency = dcPowerW > 30 ? 0.92 + 0.048 * Math.min(1, loadFactor * 2.2) : 0;
    const thermalThrottle = faultCode === 'inverter_overtemp' ? 0.56 : 1.0;
    const acGenerationW = Math.round(dcPowerW * baseEfficiency * thermalThrottle);
    const inverterTempC =
      faultCode === 'inverter_overtemp'
        ? 76.5
        : Number((ambientTempC + 8 + 14 * loadFactor).toFixed(1));

    return {
      nextCloud,
      irradianceWm2,
      sunlightPct,
      ambientTempC: Number(ambientTempC.toFixed(1)),
      panelTempC: Number(panelTempC.toFixed(1)),
      pvVoltageV,
      pvCurrentA,
      stringA_W,
      stringB_W,
      dcPowerW,
      acGenerationW,
      inverterEfficiencyPct: Number((baseEfficiency * 100).toFixed(1)),
      inverterTempC,
    };
  }

  computeBaseLoadW(minuteOfDay) {
    const h = minuteOfDay / 60;
    const morningPeak = 240 * Math.exp(-Math.pow((h - 7.5) / 1.5, 2));
    const eveningPeak = 420 * Math.exp(-Math.pow((h - 20.0) / 2.2, 2));
    const standby = 140;
    return Math.round(standby + morningPeak + eveningPeak);
  }

  stepPhysics({
    minuteOfDay,
    dtMinutes,
    weather,
    faultCode,
    applianceLoadW,
    batterySoc,
    cloudFactor,
    seasonalMultiplier = 1.0,
    noise = 0,
    liveConditions = null,
  }) {
    const solar = this.computeSolarState({
      minuteOfDay,
      weather,
      cloudFactor,
      faultCode,
      seasonalMultiplier,
      noise,
      liveConditions,
    });

    const baseLoadW = this.computeBaseLoadW(minuteOfDay);
    const expectedLoadW = baseLoadW + applianceLoadW;
    const phantomSpikeW = faultCode === 'unmonitored_load_spike' ? 1850 : 0;
    const totalLoadW = expectedLoadW + phantomSpikeW;

    const dtHours = Math.max(0, dtMinutes / 60);
    const currentEnergyWh = (batterySoc / 100) * this.specs.batteryCapacityWh;
    const minEnergyWh = (this.specs.batteryMinSoc / 100) * this.specs.batteryCapacityWh;
    const maxEnergyWh = this.specs.batteryCapacityWh;

    const bmsLimitW = faultCode === 'bms_cell_imbalance' ? 800 : null;
    const maxChargeW = bmsLimitW || this.specs.batteryMaxChargeW;
    const maxDischargeW = bmsLimitW || this.specs.batteryMaxDischargeW;

    const netSurplusW = solar.acGenerationW - totalLoadW;
    let batteryPowerW = 0;
    let nextEnergyWh = currentEnergyWh;
    let gridPowerW = 0;
    let batteryStatus = 'Idle';

    if (netSurplusW > 15) {
      const chargeHeadroomWh = Math.max(0, maxEnergyWh - currentEnergyWh);
      const maxPossibleChargeW = dtHours > 0 ? chargeHeadroomWh / (dtHours * 0.95) : maxChargeW;
      batteryPowerW = Math.round(Math.min(netSurplusW, maxChargeW, maxPossibleChargeW));
      nextEnergyWh = Math.min(maxEnergyWh, currentEnergyWh + batteryPowerW * dtHours * 0.95);
      const leftoverW = Math.max(0, netSurplusW - batteryPowerW);
      gridPowerW = faultCode === 'grid_outage' ? 0 : Math.round(leftoverW);
      batteryStatus = nextEnergyWh >= maxEnergyWh - 5 ? 'Full' : batteryPowerW > 20 ? 'Charging' : 'Float';
    } else if (netSurplusW < -15) {
      const deficitW = Math.abs(netSurplusW);
      const dischargeHeadroomWh = Math.max(0, currentEnergyWh - minEnergyWh);
      const maxPossibleDischargeW = dtHours > 0 ? (dischargeHeadroomWh * 0.95) / dtHours : maxDischargeW;
      const actualDischargeW = Math.round(Math.min(deficitW, maxDischargeW, maxPossibleDischargeW));
      batteryPowerW = -actualDischargeW;
      nextEnergyWh = Math.max(minEnergyWh, currentEnergyWh - (actualDischargeW / 0.95) * dtHours);
      const remainingDeficitW = Math.max(0, deficitW - actualDischargeW);
      gridPowerW = faultCode === 'grid_outage' ? 0 : -Math.round(remainingDeficitW);
      batteryStatus = actualDischargeW > 20 ? 'Discharging' : 'Reserve Limit';
    } else {
      batteryStatus = batterySoc >= 99.5 ? 'Full' : 'Idle';
    }

    const nextBatterySoc = Number(((nextEnergyWh / this.specs.batteryCapacityWh) * 100).toFixed(1));
    const batteryVoltageV = Number((47.2 + (nextBatterySoc / 100) * 6.8 + (batteryPowerW / 3500) * 0.8).toFixed(2));
    const batteryTempC = Number(
      (solar.ambientTempC + (faultCode === 'bms_cell_imbalance' ? 11.5 : 3.2 + Math.abs(batteryPowerW) / 1400)).toFixed(1)
    );

    const gridVoltageV =
      faultCode === 'grid_outage' ? 0 : Number((this.specs.gridNominalV + noise * 2.4).toFixed(1));
    const gridFreqHz =
      faultCode === 'grid_outage' ? 0 : Number((this.specs.gridNominalHz + noise * 0.05).toFixed(2));

    const expectedPvW = this.specs.pvRatedWatts * (solar.sunlightPct / 100) * 0.85;
    const isPvMalfunction = solar.sunlightPct > 15 && solar.acGenerationW < expectedPvW * 0.65;
    const isLoadSpike = phantomSpikeW > 0 || (expectedLoadW > 0 && totalLoadW > expectedLoadW * 1.25);
    const isAnomaly = faultCode !== 'none' || isPvMalfunction || isLoadSpike;

    return {
      nextCloud: solar.nextCloud ?? cloudFactor,
      frame: {
        simDate: this.simDate,
        time: formatHHMM(minuteOfDay),
        minuteOfDay: Math.round(minuteOfDay),
        timestampMs: Date.now(),
        weather,
        faultCode,
        generationW: solar.acGenerationW,
        consumptionW: totalLoadW,
        expectedLoadW,
        applianceLoadW,
        baseLoadW,
        stringA_W: solar.stringA_W,
        stringB_W: solar.stringB_W,
        pvVoltageV: solar.pvVoltageV,
        pvCurrentA: solar.pvCurrentA,
        irradianceWm2: solar.irradianceWm2,
        sunlightPct: solar.sunlightPct,
        panelTempC: solar.panelTempC,
        ambientTempC: solar.ambientTempC,
        inverterEfficiencyPct: solar.inverterEfficiencyPct,
        inverterTempC: solar.inverterTempC,
        batterySoc: nextBatterySoc,
        batteryPowerW,
        batteryStatus,
        batteryVoltageV,
        batteryTempC,
        gridPowerW,
        gridStatus: faultCode === 'grid_outage' ? 'Islanded' : gridPowerW > 25 ? 'Exporting' : gridPowerW < -25 ? 'Importing' : 'Balanced',
        gridVoltageV,
        gridFreqHz,
        isAnomaly,
        source: liveConditions
          ? weather === 'clear' && faultCode === 'none'
            ? 'india-live'
            : 'india-live+modifier'
          : 'simulator',
      },
    };
  }

  async initializeHistoryIfEmpty() {
    if (!this.store || !this.userId) return;

    if (this.indiaSolarService) {
      await this.indiaSolarService.getLiveSnapshot().catch(() => null);
    }

    const existingTelemetry = await this.store.listTelemetryPoints(this.userId, 10);
    if (existingTelemetry.length === 0) {
      await this._seedTodayCurveUpToNow();
    } else {
      const latest = existingTelemetry[existingTelemetry.length - 1];
      this.batterySoc = latest.batterySoc;
      this.lastFrame = {
        ...latest,
        weather: this.weather,
        faultCode: this.faultCode,
        batteryStatus: latest.batteryPowerW > 20 ? 'Charging' : latest.batteryPowerW < -20 ? 'Discharging' : 'Idle',
        gridStatus: latest.gridPowerW > 25 ? 'Exporting' : latest.gridPowerW < -25 ? 'Importing' : 'Balanced',
      };
      this._recomputeTodayTotals(existingTelemetry);
      if (this.indiaSolarService) {
        await this.tick();
      }
    }

    const daily = await this.store.listDailySummaries(this.userId);
    if (daily.length === 0) {
      await this._seedPastSevenDays();
    }

    const monthly = await this.store.listMonthlySummaries(this.userId);
    if (monthly.length === 0) {
      await this._seedPastSixMonths();
    }
  }

  _recomputeTodayTotals(points) {
    let genWh = 0;
    let loadWh = 0;
    let impWh = 0;
    let expWh = 0;
    let peakW = 0;
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i];
      peakW = Math.max(peakW, p.generationW);
      if (i > 0) {
        const dtH = Math.max(0.0002, Math.min(2, (p.timestampMs - points[i - 1].timestampMs) / 3_600_000));
        genWh += ((p.generationW + points[i - 1].generationW) / 2) * dtH;
        loadWh += ((p.consumptionW + points[i - 1].consumptionW) / 2) * dtH;
        const avgGrid = (p.gridPowerW + points[i - 1].gridPowerW) / 2;
        if (avgGrid >= 0) expWh += avgGrid * dtH;
        else impWh += Math.abs(avgGrid) * dtH;
      }
    }
    this.todayTotals = {
      generationWh: genWh,
      consumptionWh: loadWh,
      gridImportWh: impWh,
      gridExportWh: expWh,
      peakGenerationW: peakW,
    };
  }

  async _seedTodayCurveUpToNow() {
    const istNow = getIstClockParts();
    const currentMin = Math.max(30, Math.floor(istNow.minuteOfDay));
    const stepMin = 30;
    const activeAppliances = await this.store.listActiveAppliancesForUser(this.userId);
    const applianceLoadW = activeAppliances.reduce((sum, a) => sum + a.power, 0);

    let soc = 82.0;
    let cloud = 0.96;
    const baseMidnightMs = Date.now() - Math.floor(istNow.minuteOfDay) * 60_000;

    this.todayTotals = { generationWh: 0, consumptionWh: 0, gridImportWh: 0, gridExportWh: 0, peakGenerationW: 0 };

    for (let m = 0; m <= currentMin; m += stepMin) {
      const noise = Math.sin(m * 0.13) * 0.35;
      const liveConditions = this.indiaSolarService?.resolveConditionsForMinute(m) || null;
      const { nextCloud, frame } = this.stepPhysics({
        minuteOfDay: m,
        dtMinutes: stepMin,
        weather: this.weather,
        faultCode: 'none',
        applianceLoadW,
        batterySoc: soc,
        cloudFactor: cloud,
        noise,
        liveConditions,
      });
      cloud = nextCloud;
      soc = frame.batterySoc;
      frame.timestampMs = baseMidnightMs + m * 60_000;
      await this.store.appendTelemetryPoint(this.userId, frame);

      const dtH = stepMin / 60;
      this.todayTotals.generationWh += frame.generationW * dtH;
      this.todayTotals.consumptionWh += frame.consumptionW * dtH;
      if (frame.gridPowerW >= 0) this.todayTotals.gridExportWh += frame.gridPowerW * dtH;
      else this.todayTotals.gridImportWh += Math.abs(frame.gridPowerW) * dtH;
      this.todayTotals.peakGenerationW = Math.max(this.todayTotals.peakGenerationW, frame.generationW);
      this.lastFrame = frame;
    }

    this.batterySoc = soc;
    this.cloudFactor = cloud;
    this.simMinuteOfDay = currentMin;
    const latestLive = this.indiaSolarService?.resolveConditionsForMinute(currentMin, { preferCurrent: true }) || null;
    if (latestLive) {
      this.indiaTelemetry = {
        siteName: latestLive.siteName,
        provider: latestLive.provider,
        irradianceWm2: latestLive.irradianceWm2,
        ambientTempC: latestLive.ambientTempC,
        cloudCoverPct: latestLive.cloudCoverPct,
        meritRenewableMw: latestLive.meritRenewableMw,
        meritDemandMw: latestLive.meritDemandMw,
        meritSharePct: latestLive.meritSharePct,
        fetchedAt: latestLive.fetchedAt,
        mode: this.weather === 'clear' && this.faultCode === 'none' ? 'live_india' : 'modifier',
      };
    }
  }

  _simulateFullDaySummary({ date, weather, seasonalMultiplier = 1.0, notes, hourlyCurve = null }) {
    let soc = 75.0;
    let cloud = 0.9;
    let genWh = 0;
    let loadWh = 0;
    let impWh = 0;
    let expWh = 0;
    let peakW = 0;
    const stepMin = 15;

    for (let m = 0; m < 1440; m += stepMin) {
      const noise = Math.sin(m * 0.09 + date.charCodeAt(date.length - 1)) * 0.6;
      let liveConditions = null;
      if (Array.isArray(hourlyCurve) && hourlyCurve.length > 0) {
        const h0 = Math.floor(m / 60) % 24;
        const h1 = (h0 + 1) % 24;
        const frac = (m % 60) / 60;
        const p0 = hourlyCurve.find((p) => p.hour === h0) || hourlyCurve[0];
        const p1 = hourlyCurve.find((p) => p.hour === h1) || p0;
        liveConditions = {
          irradianceWm2: Math.round(p0.irradianceWm2 + (p1.irradianceWm2 - p0.irradianceWm2) * frac),
          ambientTempC: Number((p0.ambientTempC + (p1.ambientTempC - p0.ambientTempC) * frac).toFixed(1)),
        };
      }
      const { nextCloud, frame } = this.stepPhysics({
        minuteOfDay: m,
        dtMinutes: stepMin,
        weather,
        faultCode: 'none',
        applianceLoadW: 480,
        batterySoc: soc,
        cloudFactor: cloud,
        seasonalMultiplier,
        noise,
        liveConditions,
      });
      cloud = nextCloud;
      soc = frame.batterySoc;
      const dtH = stepMin / 60;
      genWh += frame.generationW * dtH;
      loadWh += frame.consumptionW * dtH;
      if (frame.gridPowerW >= 0) expWh += frame.gridPowerW * dtH;
      else impWh += Math.abs(frame.gridPowerW) * dtH;
      peakW = Math.max(peakW, frame.generationW);
    }

    const totalGeneration = Number((genWh / 1000).toFixed(2));
    const totalConsumption = Number((loadWh / 1000).toFixed(2));
    const gridImport = Number((impWh / 1000).toFixed(2));
    const gridExport = Number((expWh / 1000).toFixed(2));
    const selfSufficiency =
      totalConsumption > 0
        ? Number(Math.min(100, ((totalConsumption - gridImport) / totalConsumption) * 100).toFixed(1))
        : 100;

    return {
      date,
      weather: WEATHER_PROFILES[weather].label,
      totalGeneration,
      totalConsumption,
      peakGeneration: Number((peakW / 1000).toFixed(2)),
      gridImport,
      gridExport,
      selfSufficiency,
      notes,
    };
  }

  async _seedPastSevenDays() {
    const regimes = [
      { weather: 'clear', notes: 'Clear sky profile; battery reached 100% SoC by midday.' },
      { weather: 'partly_cloudy', notes: 'Intermittent afternoon cloud cover caused MPPT fluctuations.' },
      { weather: 'clear', notes: 'Optimal irradiance across both PV strings with strong grid export.' },
      { weather: 'overcast', notes: 'Monsoon overcast conditions; battery buffer reduced peak grid import.' },
      { weather: 'partly_cloudy', notes: 'Morning haze cleared by 10:30 AM; steady evening discharge.' },
      { weather: 'heatwave', notes: 'High ambient cell temperature (~62 °C) caused mild thermal PV derating.' },
      { weather: 'clear', notes: 'Balanced solar production and nominal inverter thermal profile.' },
    ];

    const pastCurves = this.indiaSolarService?.getPastDailyCurves() || [];
    const today = new Date();
    for (let offset = 1; offset <= 7; offset += 1) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      const dateStr = getLocalDateString(d);
      const matchedCurve = pastCurves.find((c) => c.date === dateStr);
      const r = regimes[(offset - 1) % regimes.length];

      let weatherKey = r.weather;
      let notes = r.notes;
      let hourlyCurve = null;
      if (matchedCurve && Array.isArray(matchedCurve.hours) && matchedCurve.hours.length > 0) {
        hourlyCurve = matchedCurve.hours;
        const avgCloud =
          hourlyCurve.reduce((sum, pt) => sum + Number(pt.cloudCoverPct || 0), 0) / hourlyCurve.length;
        const maxTemp = Math.max(...hourlyCurve.map((pt) => Number(pt.ambientTempC || 25)));
        weatherKey = avgCloud >= 65 ? 'overcast' : avgCloud >= 25 ? 'partly_cloudy' : maxTemp >= 38 ? 'heatwave' : 'clear';
        notes = `Observed India satellite radiation (${this.indiaSolarService.site.name}); avg cloud ${Math.round(avgCloud)}%, peak ambient ${maxTemp.toFixed(1)} °C.`;
      }

      const summary = this._simulateFullDaySummary({
        date: dateStr,
        weather: weatherKey,
        notes,
        hourlyCurve,
      });
      await this.store.upsertDailySummary(this.userId, summary);
    }
  }

  async _seedPastSixMonths() {
    const today = new Date();
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
      const monthIndex = d.getMonth();
      const monthKey = `${d.getFullYear()}-${String(monthIndex + 1).padStart(2, '0')}`;
      const daysInMonth = new Date(d.getFullYear(), monthIndex + 1, 0).getDate();

      const isMonsoon = monthIndex >= 5 && monthIndex <= 8;
      const weather = isMonsoon ? 'partly_cloudy' : 'clear';
      const seasonalMultiplier = isMonsoon ? 0.78 : monthIndex >= 2 && monthIndex <= 4 ? 1.04 : 0.92;

      const sampleDay = this._simulateFullDaySummary({
        date: `${monthKey}-15`,
        weather,
        seasonalMultiplier,
        notes: 'Monthly physics baseline',
      });

      await this.store.upsertMonthlySummary(this.userId, {
        monthKey,
        month: `${monthNames[monthIndex]} ${d.getFullYear()}`,
        totalGeneration: Number((sampleDay.totalGeneration * daysInMonth).toFixed(1)),
        totalConsumption: Number((sampleDay.totalConsumption * daysInMonth).toFixed(1)),
        gridImport: Number((sampleDay.gridImport * daysInMonth).toFixed(1)),
        gridExport: Number((sampleDay.gridExport * daysInMonth).toFixed(1)),
      });
    }
  }

  async tick({ force = false } = {}) {
    if (this._tickPromise) {
      if (!force) return null;
      await this._tickPromise.catch(() => null);
    }
    this._tickPromise = this._runTick().finally(() => {
      this._tickPromise = null;
    });
    return this._tickPromise;
  }

  async _runTick() {
    if (this.isPaused) return null;

    const realSeconds = this.tickIntervalMs / 1000;
    const dtMinutes = (realSeconds * this.timeScale) / 60;
    this.simMinuteOfDay += dtMinutes;

    if (this.simMinuteOfDay >= 1440) {
      this.simMinuteOfDay %= 1440;
      const prevDate = this.simDate;
      const totalGen = Number((this.todayTotals.generationWh / 1000).toFixed(2));
      const totalLoad = Number((this.todayTotals.consumptionWh / 1000).toFixed(2));
      const gridImp = Number((this.todayTotals.gridImportWh / 1000).toFixed(2));
      const gridExp = Number((this.todayTotals.gridExportWh / 1000).toFixed(2));
      await this.store.upsertDailySummary(this.userId, {
        date: prevDate,
        weather: WEATHER_PROFILES[this.weather].label,
        totalGeneration: totalGen,
        totalConsumption: totalLoad,
        peakGeneration: Number((this.todayTotals.peakGenerationW / 1000).toFixed(2)),
        gridImport: gridImp,
        gridExport: gridExp,
        selfSufficiency: totalLoad > 0 ? Number(Math.min(100, ((totalLoad - gridImp) / totalLoad) * 100).toFixed(1)) : 100,
        notes: 'Simulated 24-hour microgrid cycle.',
      });
      this.todayTotals = { generationWh: 0, consumptionWh: 0, gridImportWh: 0, gridExportWh: 0, peakGenerationW: 0 };
      this.simDate = getLocalDateString(new Date());
    }

    const activeAppliances = await this.store.listActiveAppliancesForUser(this.userId);
    const applianceLoadW = activeAppliances.reduce((sum, a) => sum + a.power, 0);
    const noise = (Math.random() - 0.5) * 2;

    if (this.indiaSolarService) {
      await this.indiaSolarService.getLiveSnapshot().catch(() => null);
    }
    const istNow = getIstClockParts();
    const realMinuteOfDay = Math.floor(istNow.minuteOfDay);
    const minuteDiff = Math.abs(realMinuteOfDay - this.simMinuteOfDay);
    const preferCurrent = minuteDiff <= 25 || minuteDiff >= 1415;
    const liveConditions = this.indiaSolarService?.resolveConditionsForMinute(this.simMinuteOfDay, { preferCurrent }) || null;

    if (liveConditions) {
      this.indiaTelemetry = {
        siteName: liveConditions.siteName,
        provider: liveConditions.provider,
        irradianceWm2: liveConditions.irradianceWm2,
        ambientTempC: liveConditions.ambientTempC,
        cloudCoverPct: liveConditions.cloudCoverPct,
        meritRenewableMw: liveConditions.meritRenewableMw,
        meritDemandMw: liveConditions.meritDemandMw,
        meritSharePct: liveConditions.meritSharePct,
        fetchedAt: liveConditions.fetchedAt,
        mode: this.weather === 'clear' && this.faultCode === 'none' ? 'live_india' : 'modifier',
      };
    } else {
      this.indiaTelemetry = null;
    }

    const { nextCloud, frame } = this.stepPhysics({
      minuteOfDay: this.simMinuteOfDay,
      dtMinutes,
      weather: this.weather,
      faultCode: this.faultCode,
      applianceLoadW,
      batterySoc: this.batterySoc,
      cloudFactor: this.cloudFactor,
      noise,
      liveConditions,
    });

    this.cloudFactor = nextCloud;
    this.batterySoc = frame.batterySoc;
    this.lastFrame = frame;

    const dtHours = dtMinutes / 60;
    this.todayTotals.generationWh += frame.generationW * dtHours;
    this.todayTotals.consumptionWh += frame.consumptionW * dtHours;
    if (frame.gridPowerW >= 0) this.todayTotals.gridExportWh += frame.gridPowerW * dtHours;
    else this.todayTotals.gridImportWh += Math.abs(frame.gridPowerW) * dtHours;
    this.todayTotals.peakGenerationW = Math.max(this.todayTotals.peakGenerationW, frame.generationW);

    await this.store.appendTelemetryPoint(this.userId, frame);
    await this._evaluateAlerts(frame);

    const payload = this.getSnapshot(frame);
    this.emit('telemetry', payload);
    return payload;
  }

  async _evaluateAlerts(frame) {
    if (frame.faultCode === 'pv_soiling_fault' && frame.sunlightPct > 15) {
      const alert = await this.store.createAlert({
        userId: this.userId,
        title: 'PV String Degradation Detected',
        message: `String B output (${frame.stringB_W} W) is 62% below String A (${frame.stringA_W} W) under ${frame.irradianceWm2} W/m² irradiance.`,
        severity: 'warning',
        source: 'pv-diagnostics',
        code: 'FAULT_PV_SOILING',
      });
      if (alert) this.emit('alert', alert);
    } else if (frame.faultCode === 'inverter_overtemp') {
      const alert = await this.store.createAlert({
        userId: this.userId,
        title: 'Inverter Over-Temperature Throttling',
        message: `Inverter heatsink reached ${frame.inverterTempC} °C. Active output derated to protect IGBT stage.`,
        severity: 'critical',
        source: 'inverter',
        code: 'FAULT_INVERTER_OVERTEMP',
      });
      if (alert) this.emit('alert', alert);
    } else if (frame.faultCode === 'bms_cell_imbalance') {
      const alert = await this.store.createAlert({
        userId: this.userId,
        title: 'Battery BMS Current Limiting',
        message: `Cell voltage delta high; charge/discharge capped at 800 W (Pack temp ${frame.batteryTempC} °C).`,
        severity: 'warning',
        source: 'bms',
        code: 'FAULT_BMS_LIMIT',
      });
      if (alert) this.emit('alert', alert);
    } else if (frame.faultCode === 'grid_outage') {
      const shedCount = await this.store.shedSheddableAppliances(this.userId);
      const alert = await this.store.createAlert({
        userId: this.userId,
        title: 'Grid Outage — Islanded Backup Active',
        message: `Utility grid lost (0 V / 0 Hz). Microgrid isolated on LiFePO₄ backup${shedCount > 0 ? `; auto-shed ${shedCount} non-essential load(s)` : ''}.`,
        severity: 'critical',
        source: 'grid-relay',
        code: 'FAULT_GRID_OUTAGE',
      });
      if (alert) this.emit('alert', alert);
    } else if (frame.faultCode === 'unmonitored_load_spike') {
      const alert = await this.store.createAlert({
        userId: this.userId,
        title: 'Unexpected Consumption Spike',
        message: `Measured load (${frame.consumptionW} W) exceeds expected appliance schedule (${frame.expectedLoadW} W).`,
        severity: 'warning',
        source: 'load-monitor',
        code: 'FAULT_LOAD_SPIKE',
      });
      if (alert) this.emit('alert', alert);
      if (Date.now() - this.lastSpikeLoggedAt > 30_000) {
        this.lastSpikeLoggedAt = Date.now();
        await this.store.createSpikeLog({
          userId: this.userId,
          expectedW: frame.expectedLoadW,
          actualW: frame.consumptionW,
          cause: 'Unmonitored inductive surge (+1850 W)',
        });
      }
    }
  }

  getSnapshot(frame = this.lastFrame) {
    const genKwh = Number((this.todayTotals.generationWh / 1000).toFixed(2));
    const loadKwh = Number((this.todayTotals.consumptionWh / 1000).toFixed(2));
    const impKwh = Number((this.todayTotals.gridImportWh / 1000).toFixed(2));
    const expKwh = Number((this.todayTotals.gridExportWh / 1000).toFixed(2));
    const selfConsumedKwh = Math.max(0, genKwh - expKwh);
    const savingsInr = Number(
      (selfConsumedKwh * this.specs.tariffImportPerKwh + expKwh * this.specs.tariffExportPerKwh).toFixed(2)
    );
    const co2AvoidedKg = Number((genKwh * this.specs.gridEmissionFactorKgPerKwh).toFixed(2));

    return {
      frame,
      config: {
        weather: this.weather,
        faultCode: this.faultCode,
        timeScale: this.timeScale,
        isPaused: this.isPaused,
        simTime: formatHHMM(this.simMinuteOfDay),
      },
      todaySummary: {
        generationKwh: genKwh,
        consumptionKwh: loadKwh,
        gridImportKwh: impKwh,
        gridExportKwh: expKwh,
        peakGenerationKw: Number((this.todayTotals.peakGenerationW / 1000).toFixed(2)),
        savingsInr,
        co2AvoidedKg,
      },
      specs: this.specs,
      indiaTelemetry: this.indiaTelemetry,
    };
  }

  async updateConfig({ weather, timeScale, faultCode, jumpToTime, isPaused }) {
    if (typeof weather === 'string' && Object.hasOwn(WEATHER_PROFILES, weather)) {
      this.weather = weather;
    }
    if (typeof timeScale === 'number' && [1, 60, 300, 1200].includes(timeScale)) {
      this.timeScale = timeScale;
    }
    if (typeof isPaused === 'boolean') {
      this.isPaused = isPaused;
    }
    if (typeof faultCode === 'string' && Object.hasOwn(FAULT_SCENARIOS, faultCode)) {
      const prevFault = this.faultCode;
      this.faultCode = faultCode;
      if (faultCode === 'none' && prevFault !== 'none') {
        await this.store.createAlert({
          userId: this.userId,
          title: 'Fault Cleared — System Nominal',
          message: `Cleared "${FAULT_SCENARIOS[prevFault].label}". Microgrid returned to nominal telemetry.`,
          severity: 'optimal',
          source: 'simulator',
          code: null,
        });
      }
    }
    if (jumpToTime === 'now') {
      this.simMinuteOfDay = getIstClockParts().minuteOfDay;
    } else if (typeof jumpToTime === 'string' && /^\d{2}:\d{2}$/.test(jumpToTime)) {
      const [hh, mm] = jumpToTime.split(':').map(Number);
      if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
        this.simMinuteOfDay = hh * 60 + mm;
      }
    }

    const wasPaused = this.isPaused;
    this.isPaused = false;
    const snapshot = await this.tick({ force: true });
    this.isPaused = wasPaused;
    return snapshot;
  }

  async reset() {
    this.weather = 'clear';
    this.faultCode = 'none';
    this.timeScale = 1;
    this.isPaused = false;
    await this.store.clearTelemetryPoints(this.userId);
    await this._seedTodayCurveUpToNow();
    await this.store.createAlert({
      userId: this.userId,
      title: 'Simulator Reset',
      message: 'Hardware twin reset to clear sky and nominal parameters synced to local time.',
      severity: 'info',
      source: 'simulator',
      code: null,
    });
    return this.getSnapshot();
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.tick().catch((err) => console.error(`[simulator:${this.userId}] tick error:`, err.message));
    }, this.tickIntervalMs);
    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

class SimulatorManager {
  constructor({ store, tickIntervalMs = 2000, indiaSolarService = null, idleTimeoutMs = 30 * 60_000 } = {}) {
    this.store = store;
    this.tickIntervalMs = tickIntervalMs;
    this.indiaSolarService = indiaSolarService;
    this.idleTimeoutMs = idleTimeoutMs;
    this.simulators = new Map();
    this.lastAccess = new Map();
    this.pendingInits = new Map();
    this.running = false;
    this.cleanupTimer = null;
  }

  async getSimulator(userId) {
    if (!userId) throw new Error('userId is required to resolve microgrid simulator');
    if (this.simulators.has(userId)) {
      this.lastAccess.set(userId, Date.now());
      return this.simulators.get(userId);
    }
    if (this.pendingInits.has(userId)) {
      return this.pendingInits.get(userId);
    }

    const initPromise = (async () => {
      const user = await this.store.findUserById(userId).catch(() => null);
      const sim = new MicrogridSimulator({
        store: this.store,
        userId,
        tickIntervalMs: this.tickIntervalMs,
        indiaSolarService: this.indiaSolarService,
        specs: user?.profile || null,
      });
      await sim.initializeHistoryIfEmpty();
      if (this.running) {
        sim.start();
      }
      this.simulators.set(userId, sim);
      this.lastAccess.set(userId, Date.now());
      this.pendingInits.delete(userId);
      return sim;
    })();

    this.pendingInits.set(userId, initPromise);
    return initPromise;
  }

  evictIdleSimulators() {
    if (!this.idleTimeoutMs || this.idleTimeoutMs <= 0) return 0;
    const cutoff = Date.now() - this.idleTimeoutMs;
    let evicted = 0;
    for (const [userId, sim] of this.simulators.entries()) {
      const last = this.lastAccess.get(userId) || 0;
      const hasListeners = sim.listenerCount('telemetry') > 0 || sim.listenerCount('alert') > 0;
      if (!hasListeners && last < cutoff) {
        sim.stop();
        this.simulators.delete(userId);
        this.lastAccess.delete(userId);
        evicted += 1;
      }
    }
    return evicted;
  }

  startAll() {
    this.running = true;
    for (const sim of this.simulators.values()) {
      sim.start();
    }
    if (!this.cleanupTimer && this.idleTimeoutMs > 0) {
      this.cleanupTimer = setInterval(() => this.evictIdleSimulators(), 5 * 60_000);
      if (typeof this.cleanupTimer.unref === 'function') {
        this.cleanupTimer.unref();
      }
    }
  }

  stopAll() {
    this.running = false;
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    for (const sim of this.simulators.values()) {
      sim.stop();
    }
  }

  getActiveCount() {
    return this.simulators.size;
  }
}

module.exports = {
  MicrogridSimulator,
  SimulatorManager,
  SYSTEM_SPECS,
  WEATHER_PROFILES,
  FAULT_SCENARIOS,
  formatHHMM,
};
