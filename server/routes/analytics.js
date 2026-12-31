const express = require('express');
const { SYSTEM_SPECS } = require('../services/simulator');
const { computeReserveAdvisory } = require('../services/predictiveReserveService');
const { computeSurvivalRuntime } = require('../services/survivalRuntimeService');
const { computeCleaningAdvisory } = require('../services/cleaningAdvisorService');

function createAnalyticsRoutes({ store, simulatorManager, requireAuth, indiaSolarService = null }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/history', async (req, res, next) => {
    try {
      await simulatorManager.getSimulator(req.user.id);
      const days = await store.listDailySummaries(req.user.id);
      res.json({ days });
    } catch (err) {
      next(err);
    }
  });

  router.get('/economy', async (req, res, next) => {
    try {
      await simulatorManager.getSimulator(req.user.id);
      const rawMonths = await store.listMonthlySummaries(req.user.id);
      const userProfile = req.user.profile || {};
      const importPerKwh =
        userProfile.tariffImportPerKwh !== undefined && Number.isFinite(Number(userProfile.tariffImportPerKwh))
          ? Number(userProfile.tariffImportPerKwh)
          : SYSTEM_SPECS.tariffImportPerKwh;
      const exportPerKwh =
        userProfile.tariffExportPerKwh !== undefined && Number.isFinite(Number(userProfile.tariffExportPerKwh))
          ? Number(userProfile.tariffExportPerKwh)
          : SYSTEM_SPECS.tariffExportPerKwh;

      const months = rawMonths.map((m) => {
        const selfConsumedKwh = Math.max(0, m.totalGeneration - m.gridExport);
        const directSavingsInr = Number((selfConsumedKwh * importPerKwh).toFixed(2));
        const exportCreditInr = Number((m.gridExport * exportPerKwh).toFixed(2));
        const gridBillInr = Number((m.gridImport * importPerKwh).toFixed(2));
        const totalBenefitInr = Number((directSavingsInr + exportCreditInr).toFixed(2));
        const co2AvoidedKg = Number((m.totalGeneration * SYSTEM_SPECS.gridEmissionFactorKgPerKwh).toFixed(1));
        return {
          ...m,
          directSavingsInr,
          exportCreditInr,
          gridBillInr,
          totalBenefitInr,
          co2AvoidedKg,
        };
      });

      const totals = months.reduce(
        (acc, m) => ({
          totalGeneration: Number((acc.totalGeneration + m.totalGeneration).toFixed(1)),
          totalConsumption: Number((acc.totalConsumption + m.totalConsumption).toFixed(1)),
          totalBenefitInr: Number((acc.totalBenefitInr + m.totalBenefitInr).toFixed(2)),
          totalGridBillInr: Number((acc.totalGridBillInr + m.gridBillInr).toFixed(2)),
          co2AvoidedKg: Number((acc.co2AvoidedKg + m.co2AvoidedKg).toFixed(1)),
        }),
        { totalGeneration: 0, totalConsumption: 0, totalBenefitInr: 0, totalGridBillInr: 0, co2AvoidedKg: 0 }
      );

      res.json({
        months,
        totals,
        tariffs: {
          importPerKwh,
          exportPerKwh,
          emissionFactorKgPerKwh: SYSTEM_SPECS.gridEmissionFactorKgPerKwh,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/reserve-advisory', async (req, res, next) => {
    try {
      await simulatorManager.getSimulator(req.user.id);
      if (indiaSolarService) {
        await indiaSolarService.getLiveSnapshot().catch(() => null);
      }

      const forecast = indiaSolarService?.getTomorrowForecast() || null;
      const days = await store.listDailySummaries(req.user.id);
      const dailyAvgLoadKwh =
        days.length > 0
          ? days.reduce((sum, d) => sum + Number(d.totalConsumption || 0), 0) / days.length
          : 10.0;

      const advisory = computeReserveAdvisory({
        tomorrowHours: forecast?.hours || [],
        todayHours: forecast?.todayHours || [],
        tomorrowDate: forecast?.date || null,
        profile: req.user.profile || {},
        dailyAvgLoadKwh,
        siteName: req.user.profile?.locationName || forecast?.siteName || 'Bhadla Solar Park, Rajasthan',
        provider: forecast?.provider || 'unavailable',
        fetchedAt: forecast?.fetchedAt || null,
      });

      res.json(advisory);
    } catch (err) {
      next(err);
    }
  });

  router.get('/survival-runtime', async (req, res, next) => {
    try {
      const sim = await simulatorManager.getSimulator(req.user.id);
      const snap = sim.getSnapshot();
      const activeAppliances = await store.listActiveAppliancesForUser(req.user.id);

      const runtime = computeSurvivalRuntime({
        batterySoc: snap.frame?.batterySoc ?? sim.batterySoc,
        batteryCapacityWh: snap.specs?.batteryCapacityWh ?? 10000,
        batteryMinSoc: snap.specs?.batteryMinSoc ?? 10,
        baseLoadW: snap.frame?.baseLoadW ?? sim.computeBaseLoadW(sim.simMinuteOfDay),
        activeAppliances,
        currentMinuteOfDay: sim.simMinuteOfDay,
        solarGenerationW: snap.frame?.generationW ?? 0,
      });

      res.json(runtime);
    } catch (err) {
      next(err);
    }
  });

  router.get('/cleaning-advisor', async (req, res, next) => {
    try {
      const sim = await simulatorManager.getSimulator(req.user.id);
      if (indiaSolarService) {
        await indiaSolarService.getLiveSnapshot().catch(() => null);
      }
      const snap = sim.getSnapshot();
      const forecast = indiaSolarService?.getTomorrowForecast() || null;
      const dailySummaries = await store.listDailySummaries(req.user.id);

      const advisory = computeCleaningAdvisory({
        frame: snap.frame,
        faultCode: snap.config?.faultCode || 'none',
        tomorrowHours: forecast?.hours || [],
        todayHours: forecast?.todayHours || [],
        dailySummaries,
        profile: req.user.profile || {},
        siteName: req.user.profile?.locationName || forecast?.siteName || 'Bhadla Solar Park, Rajasthan',
      });

      res.json(advisory);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = createAnalyticsRoutes;
