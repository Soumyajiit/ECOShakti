const DEFAULT_SITE = Object.freeze({
  name: 'Bhadla Solar Park, Rajasthan',
  latitude: 27.5397,
  longitude: 71.9153,
  timezone: 'Asia/Kolkata',
  // Approximate All-India installed renewable baseline (MW) for proportional rooftop normalization
  nationalRenewableCapacityMw: 195000,
});

const MERIT_ALL_INDIA_URL = 'https://meritindia.in/Dashboard/BindAllIndiaMap';

function parseIndianNumber(raw) {
  if (raw === undefined || raw === null) return null;
  const cleaned = String(raw).replace(/,/g, '').trim();
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function parseMeritAllIndiaHtml(html) {
  if (typeof html !== 'string' || !html) return null;
  const cardRegex =
    /<div class="gen_title_sec"[^>]*>([\s\S]*?)<\/div>\s*<div class="gen_value_sec"[^>]*>\s*<span class="counter"[^>]*>\s*([0-9,]+)/gi;

  const metrics = {};
  let match;
  while ((match = cardRegex.exec(html)) !== null) {
    const label = match[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
    const val = parseIndianNumber(match[2]);
    if (val !== null) {
      metrics[label] = val;
    }
  }

  const demandMetMw = metrics['DEMAND MET'] ?? null;
  const renewableMw = metrics['RENEWABLE GENERATION'] ?? null;
  if (renewableMw === null && demandMetMw === null) {
    return null;
  }

  return {
    source: 'grid-india-merit',
    demandMetMw,
    renewableMw,
    thermalMw: metrics['THERMAL GENERATION'] ?? null,
    hydroMw: metrics['HYDRO GENERATION'] ?? null,
    nuclearMw: metrics['NUCLEAR GENERATION'] ?? null,
    gasMw: metrics['GAS GENERATION'] ?? null,
    storageMw: metrics['STORAGE GENERATION'] ?? null,
    renewableSharePct:
      demandMetMw && renewableMw !== null ? Number(((renewableMw / demandMetMw) * 100).toFixed(1)) : null,
  };
}

function buildOpenMeteoUrl(site, { model = null, pastDays = 0 } = {}) {
  const params = new URLSearchParams({
    latitude: String(site.latitude),
    longitude: String(site.longitude),
    current:
      'temperature_2m,cloud_cover,shortwave_radiation,direct_radiation,diffuse_radiation,direct_normal_irradiance,global_tilted_irradiance',
    hourly:
      'shortwave_radiation,direct_radiation,diffuse_radiation,temperature_2m,cloud_cover,precipitation,wind_gusts_10m,weather_code',
    timezone: site.timezone || 'Asia/Kolkata',
    forecast_days: '2',
  });
  if (pastDays > 0) {
    params.set('past_days', String(pastDays));
  }
  if (model) {
    params.set('models', model);
  }
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
}

function parseOpenMeteoResponse(json) {
  if (!json || typeof json !== 'object') return null;
  const cur = json.current || {};
  const hourly = json.hourly || {};
  const times = Array.isArray(hourly.time) ? hourly.time : [];
  if (times.length === 0 && cur.shortwave_radiation === undefined) return null;

  const byDate = new Map();
  for (let i = 0; i < times.length; i += 1) {
    const iso = String(times[i]);
    const [datePart, timePart = '00:00'] = iso.split('T');
    const hour = Number(timePart.slice(0, 2));
    if (!Number.isFinite(hour)) continue;
    if (!byDate.has(datePart)) {
      byDate.set(datePart, []);
    }
    byDate.get(datePart).push({
      hour,
      irradianceWm2: Number(hourly.shortwave_radiation?.[i] ?? 0),
      directWm2: Number(hourly.direct_radiation?.[i] ?? 0),
      diffuseWm2: Number(hourly.diffuse_radiation?.[i] ?? 0),
      ambientTempC: Number(hourly.temperature_2m?.[i] ?? 26),
      cloudCoverPct: Number(hourly.cloud_cover?.[i] ?? 0),
      precipitationMm: Number(hourly.precipitation?.[i] ?? 0),
      windGustKmh: Number(hourly.wind_gusts_10m?.[i] ?? 0),
      weatherCode: Number(hourly.weather_code?.[i] ?? 0),
    });
  }

  const dates = Array.from(byDate.keys()).sort();
  const todayDate = cur.time ? String(cur.time).split('T')[0] : dates[dates.length - 1];
  const todayHours = byDate.get(todayDate) || (dates.length > 0 ? byDate.get(dates[dates.length - 1]) : []);
  const futureDates = dates.filter((d) => d > todayDate);
  const tomorrowDate = futureDates[0] || null;
  const tomorrowHours = tomorrowDate ? byDate.get(tomorrowDate) || [] : [];

  const pastDays = [];
  for (const d of dates) {
    if (d < todayDate) {
      pastDays.push({ date: d, hours: byDate.get(d) });
    }
  }

  return {
    todayDate,
    tomorrowDate,
    current: {
      time: cur.time || null,
      irradianceWm2: Number(cur.shortwave_radiation ?? 0),
      tiltedIrradianceWm2: Number(cur.global_tilted_irradiance ?? cur.shortwave_radiation ?? 0),
      dniWm2: Number(cur.direct_normal_irradiance ?? 0),
      ambientTempC: Number(cur.temperature_2m ?? 26),
      cloudCoverPct: Number(cur.cloud_cover ?? 0),
    },
    todayHours,
    tomorrowHours,
    pastDays,
  };
}

function parseMetNoResponse(json, site) {
  const series = json?.properties?.timeseries;
  if (!Array.isArray(series) || series.length === 0) return null;

  const byDate = new Map();
  let current = null;

  for (const item of series) {
    const dt = new Date(item.time);
    if (Number.isNaN(dt.getTime())) continue;
    const istParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: site.timezone || 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hour12: false,
    }).formatToParts(dt);
    const map = Object.fromEntries(istParts.map((p) => [p.type, p.value]));
    const dateStr = `${map.year}-${map.month}-${map.day}`;
    const hour = Number(map.hour) % 24;
    const details = item.data?.instant?.details || {};
    const ambientTempC = Number(details.air_temperature ?? 26);
    const cloudCoverPct = Number(details.cloud_area_fraction ?? 0);

    // Kasten-Czeplak cloud-attenuated solar irradiance curve for Bhadla latitude
    const minuteOfDay = hour * 60 + 30;
    const sunrise = 345;
    const sunset = 1095;
    let irradianceWm2 = 0;
    if (minuteOfDay > sunrise && minuteOfDay < sunset) {
      const solarRatio = Math.sin((Math.PI * (minuteOfDay - sunrise)) / (sunset - sunrise));
      const clearSkyWm2 = 980 * Math.pow(Math.max(0, solarRatio), 1.35);
      const cloudFrac = Math.max(0, Math.min(1, cloudCoverPct / 100));
      const transmittance = Math.max(0.18, 1 - 0.75 * Math.pow(cloudFrac, 3.4));
      irradianceWm2 = Math.round(clearSkyWm2 * transmittance);
    }

    if (!current) {
      current = {
        time: item.time,
        irradianceWm2,
        tiltedIrradianceWm2: irradianceWm2,
        dniWm2: Math.round(irradianceWm2 * 0.78),
        ambientTempC,
        cloudCoverPct,
      };
    }

    if (!byDate.has(dateStr)) byDate.set(dateStr, []);
    byDate.get(dateStr).push({
      hour,
      irradianceWm2,
      directWm2: Math.round(irradianceWm2 * 0.75),
      diffuseWm2: Math.round(irradianceWm2 * 0.25),
      ambientTempC,
      cloudCoverPct,
    });
  }

  const dates = Array.from(byDate.keys()).sort();
  if (dates.length === 0) return null;
  const todayDate = dates[0];
  return {
    todayDate,
    current,
    todayHours: byDate.get(todayDate) || [],
    pastDays: [],
  };
}

class IndiaSolarService {
  constructor({
    enabled = true,
    site = DEFAULT_SITE,
    cacheTtlMs = 5 * 60_000,
    timeoutMs = 7500,
    fetchImpl = globalThis.fetch,
  } = {}) {
    this.enabled = enabled;
    this.site = { ...DEFAULT_SITE, ...site };
    this.cacheTtlMs = cacheTtlMs;
    this.timeoutMs = timeoutMs;
    this.fetchImpl = fetchImpl;

    this.cachedSnapshot = null;
    this.cacheExpiresAt = 0;
    this.inflightPromise = null;
  }

  async _fetchWithTimeout(url, asJson = true) {
    if (typeof this.fetchImpl !== 'function') {
      throw new Error('fetch is unavailable');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'ECOShakti-Microgrid-Telemetry/1.0',
          Accept: asJson ? 'application/json' : 'text/html,application/xhtml+xml',
        },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      return asJson ? await res.json() : await res.text();
    } finally {
      clearTimeout(timer);
    }
  }

  async _fetchOpenMeteoWithFallback() {
    const urls = [
      { label: 'open-meteo-forecast', url: buildOpenMeteoUrl(this.site, { pastDays: 7 }), parser: parseOpenMeteoResponse },
      { label: 'open-meteo-satellite-seamless', url: buildOpenMeteoUrl(this.site, { model: 'satellite_radiation_seamless', pastDays: 1 }), parser: parseOpenMeteoResponse },
      {
        label: 'met-no-bhadla',
        url: `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${this.site.latitude}&lon=${this.site.longitude}`,
        parser: (json) => parseMetNoResponse(json, this.site),
      },
    ];

    let lastErr = null;
    for (const candidate of urls) {
      try {
        const json = await this._fetchWithTimeout(candidate.url, true);
        const parsed = candidate.parser(json);
        if (parsed) {
          return { provider: candidate.label, data: parsed };
        }
      } catch (err) {
        lastErr = err;
      }
    }
    if (lastErr) {
      throw lastErr;
    }
    return null;
  }

  async _fetchMeritSafe() {
    try {
      const html = await this._fetchWithTimeout(MERIT_ALL_INDIA_URL, false);
      return parseMeritAllIndiaHtml(html);
    } catch {
      return null;
    }
  }

  async getLiveSnapshot({ forceRefresh = false } = {}) {
    if (!this.enabled) return null;

    const now = Date.now();
    if (!forceRefresh && this.cachedSnapshot && now < this.cacheExpiresAt) {
      return this.cachedSnapshot;
    }

    if (this.inflightPromise) {
      return this.inflightPromise;
    }

    this.inflightPromise = (async () => {
      try {
        const [merit, meteoRes] = await Promise.all([
          this._fetchMeritSafe(),
          this._fetchOpenMeteoWithFallback().catch(() => null),
        ]);

        if (!merit && !meteoRes) {
          if (this.cachedSnapshot) {
            return { ...this.cachedSnapshot, staleCache: true };
          }
          return null;
        }

        const meritNormalizedFactor =
          merit && merit.renewableMw !== null
            ? Number(Math.max(0.05, Math.min(1.0, merit.renewableMw / this.site.nationalRenewableCapacityMw)).toFixed(3))
            : null;

        const snapshot = {
          fetchedAt: new Date().toISOString(),
          siteName: this.site.name,
          coordinates: { latitude: this.site.latitude, longitude: this.site.longitude },
          timezone: this.site.timezone,
          provider: [merit ? 'grid-india-merit' : null, meteoRes?.provider || null].filter(Boolean).join('+'),
          merit,
          meritNormalizedFactor,
          openMeteo: meteoRes?.data || null,
          staleCache: false,
        };

        this.cachedSnapshot = snapshot;
        this.cacheExpiresAt = Date.now() + this.cacheTtlMs;
        return snapshot;
      } finally {
        this.inflightPromise = null;
      }
    })();

    return this.inflightPromise;
  }

  /**
   * Resolves real Indian irradiance (W/m²) and ambient temperature (°C) for a given minuteOfDay.
   * Uses Open-Meteo Bhadla hourly/current satellite observations and calibrates/falls back
   * proportionally using Grid-India MERIT live renewable MW telemetry.
   */
  resolveConditionsForMinute(minuteOfDay, { preferCurrent = false } = {}) {
    const snap = this.cachedSnapshot;
    if (!snap) return null;

    const m = ((minuteOfDay % 1440) + 1440) % 1440;
    const hours = snap.openMeteo?.todayHours || [];

    if (preferCurrent && snap.openMeteo?.current) {
      const cur = snap.openMeteo.current;
      return {
        irradianceWm2: Math.max(0, Math.min(1150, Math.round(cur.tiltedIrradianceWm2 || cur.irradianceWm2 || 0))),
        ambientTempC: Number((cur.ambientTempC ?? 27).toFixed(1)),
        cloudCoverPct: Number((cur.cloudCoverPct ?? 0).toFixed(0)),
        meritRenewableMw: snap.merit?.renewableMw ?? null,
        meritDemandMw: snap.merit?.demandMetMw ?? null,
        meritSharePct: snap.merit?.renewableSharePct ?? null,
        provider: snap.provider,
        siteName: snap.siteName,
        fetchedAt: snap.fetchedAt,
      };
    }

    if (hours.length > 0) {
      const exactHour = m / 60;
      const h0 = Math.floor(exactHour) % 24;
      const h1 = (h0 + 1) % 24;
      const frac = exactHour - Math.floor(exactHour);

      const p0 = hours.find((h) => h.hour === h0) || hours[0];
      const p1 = hours.find((h) => h.hour === h1) || p0;

      const irradianceWm2 = Math.max(
        0,
        Math.min(1150, Math.round(p0.irradianceWm2 + (p1.irradianceWm2 - p0.irradianceWm2) * frac))
      );
      const ambientTempC = Number((p0.ambientTempC + (p1.ambientTempC - p0.ambientTempC) * frac).toFixed(1));
      const cloudCoverPct = Math.round(p0.cloudCoverPct + (p1.cloudCoverPct - p0.cloudCoverPct) * frac);

      return {
        irradianceWm2,
        ambientTempC,
        cloudCoverPct,
        meritRenewableMw: snap.merit?.renewableMw ?? null,
        meritDemandMw: snap.merit?.demandMetMw ?? null,
        meritSharePct: snap.merit?.renewableSharePct ?? null,
        provider: snap.provider,
        siteName: snap.siteName,
        fetchedAt: snap.fetchedAt,
      };
    }

    // Fallback when Open-Meteo is down but Grid-India MERIT live MW telemetry is available
    if (snap.merit && snap.meritNormalizedFactor !== null) {
      const sunrise = 345;
      const sunset = 1095;
      if (m <= sunrise || m >= sunset) {
        return {
          irradianceWm2: 0,
          ambientTempC: 24.0,
          cloudCoverPct: 20,
          meritRenewableMw: snap.merit.renewableMw,
          meritDemandMw: snap.merit.demandMetMw,
          meritSharePct: snap.merit.renewableSharePct,
          provider: snap.provider,
          siteName: snap.siteName,
          fetchedAt: snap.fetchedAt,
        };
      }
      const solarRatio = Math.sin((Math.PI * (m - sunrise)) / (sunset - sunrise));
      const envelope = Math.pow(Math.max(0, solarRatio), 1.35);
      // Scale MERIT national renewable utilization factor smoothly across solar curve
      const normalizedFactor = Math.max(0.35, Math.min(1.0, snap.meritNormalizedFactor * 1.85));
      return {
        irradianceWm2: Math.round(1000 * envelope * normalizedFactor),
        ambientTempC: Number((24 + 10 * envelope).toFixed(1)),
        cloudCoverPct: Math.round((1 - normalizedFactor) * 60),
        meritRenewableMw: snap.merit.renewableMw,
        meritDemandMw: snap.merit.demandMetMw,
        meritSharePct: snap.merit.renewableSharePct,
        provider: snap.provider,
        siteName: snap.siteName,
        fetchedAt: snap.fetchedAt,
      };
    }

    return null;
  }

  getPastDailyCurves() {
    return this.cachedSnapshot?.openMeteo?.pastDays || [];
  }

  getTomorrowForecast() {
    const snap = this.cachedSnapshot;
    if (!snap?.openMeteo) return null;
    return {
      date: snap.openMeteo.tomorrowDate || null,
      hours: snap.openMeteo.tomorrowHours || [],
      todayHours: snap.openMeteo.todayHours || [],
      siteName: snap.siteName,
      provider: snap.provider,
      fetchedAt: snap.fetchedAt,
    };
  }
}

module.exports = {
  IndiaSolarService,
  DEFAULT_SITE,
  MERIT_ALL_INDIA_URL,
  parseIndianNumber,
  parseMeritAllIndiaHtml,
  parseOpenMeteoResponse,
  buildOpenMeteoUrl,
};
