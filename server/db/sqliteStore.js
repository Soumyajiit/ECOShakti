const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

class SqliteStore {
  constructor(dbPath) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.mode = 'sqlite';
    this._initSchema();
  }

  _initSchema() {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'operator',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS appliances (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        power INTEGER NOT NULL,
        category TEXT NOT NULL DEFAULT 'Other',
        priority TEXT NOT NULL DEFAULT 'sheddable',
        is_on INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
    `);

    // Ensure user profile columns exist for personalized microgrid specs
    const userCols = this.db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
    const profileMigrations = [
      ['site_name', "TEXT NOT NULL DEFAULT 'ECOShakti Rooftop Microgrid'"],
      ['location_name', "TEXT NOT NULL DEFAULT 'Bhadla Solar Park, Rajasthan'"],
      ['pv_rated_watts', 'INTEGER NOT NULL DEFAULT 4000'],
      ['battery_capacity_wh', 'INTEGER NOT NULL DEFAULT 10000'],
      ['battery_min_soc', 'INTEGER NOT NULL DEFAULT 10'],
      ['inverter_rated_va', 'INTEGER NOT NULL DEFAULT 5000'],
      ['tariff_import_per_kwh', 'REAL NOT NULL DEFAULT 6.5'],
      ['tariff_export_per_kwh', 'REAL NOT NULL DEFAULT 3.5'],
      ['auth_provider', "TEXT NOT NULL DEFAULT 'local'"],
      ['google_id', 'TEXT'],
      ['avatar_url', "TEXT NOT NULL DEFAULT ''"],
    ];
    for (const [col, def] of profileMigrations) {
      if (!userCols.includes(col)) {
        this.db.exec(`ALTER TABLE users ADD COLUMN ${col} ${def}`);
      }
    }

    // Migrate legacy single-tenant telemetry/summary tables if they lack user_id
    const telemetryCols = this.db.prepare('PRAGMA table_info(telemetry_points)').all();
    if (telemetryCols.length > 0 && !telemetryCols.some((c) => c.name === 'user_id')) {
      this.db.exec(`
        DROP TABLE IF EXISTS alerts;
        DROP TABLE IF EXISTS spike_logs;
        DROP TABLE IF EXISTS telemetry_points;
        DROP TABLE IF EXISTS daily_summaries;
        DROP TABLE IF EXISTS monthly_summaries;
      `);
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS alerts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'info',
        source TEXT NOT NULL DEFAULT 'system',
        code TEXT,
        acknowledged INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS spike_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        expected_w INTEGER NOT NULL,
        actual_w INTEGER NOT NULL,
        excess_w INTEGER NOT NULL,
        cause TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS telemetry_points (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        sim_date TEXT NOT NULL,
        time_label TEXT NOT NULL,
        timestamp_ms INTEGER NOT NULL,
        generation_w INTEGER NOT NULL,
        consumption_w INTEGER NOT NULL,
        battery_soc REAL NOT NULL,
        sunlight_pct INTEGER NOT NULL,
        irradiance_wm2 INTEGER NOT NULL,
        battery_power_w INTEGER NOT NULL,
        grid_power_w INTEGER NOT NULL,
        fault_code TEXT NOT NULL DEFAULT 'none',
        is_anomaly INTEGER NOT NULL DEFAULT 0,
        source TEXT NOT NULL DEFAULT 'simulator',
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_telemetry_user_ts ON telemetry_points (user_id, timestamp_ms);

      CREATE TABLE IF NOT EXISTS daily_summaries (
        user_id TEXT NOT NULL,
        date TEXT NOT NULL,
        weather TEXT NOT NULL,
        total_gen_kwh REAL NOT NULL,
        total_load_kwh REAL NOT NULL,
        peak_gen_kw REAL NOT NULL,
        grid_import_kwh REAL NOT NULL,
        grid_export_kwh REAL NOT NULL,
        self_sufficiency_pct REAL NOT NULL,
        notes TEXT NOT NULL,
        PRIMARY KEY (user_id, date),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS monthly_summaries (
        user_id TEXT NOT NULL,
        month_key TEXT NOT NULL,
        month_label TEXT NOT NULL,
        total_gen_kwh REAL NOT NULL,
        total_load_kwh REAL NOT NULL,
        grid_import_kwh REAL NOT NULL,
        grid_export_kwh REAL NOT NULL,
        PRIMARY KEY (user_id, month_key),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
    `);
  }

  close() {
    this.db.close();
  }

  _mapUserRow(row, includePasswordHash = false) {
    if (!row) return null;
    const mapped = {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      authProvider: row.auth_provider || 'local',
      googleId: row.google_id || null,
      avatarUrl: row.avatar_url || '',
      createdAt: row.created_at,
      profile: {
        siteName: row.site_name || 'ECOShakti Rooftop Microgrid',
        locationName: row.location_name || 'Bhadla Solar Park, Rajasthan',
        pvRatedWatts: Number(row.pv_rated_watts || 4000),
        batteryCapacityWh: Number(row.battery_capacity_wh || 10000),
        batteryMinSoc: Number(row.battery_min_soc || 10),
        inverterRatedVA: Number(row.inverter_rated_va || 5000),
        tariffImportPerKwh: Number(row.tariff_import_per_kwh ?? 6.5),
        tariffExportPerKwh: Number(row.tariff_export_per_kwh ?? 3.5),
      },
    };
    if (includePasswordHash) {
      mapped.passwordHash = row.password_hash;
    }
    return mapped;
  }

  // --- Users ---
  async findUserByEmail(email) {
    const row = this.db
      .prepare('SELECT id, name, email, password_hash, role, auth_provider, google_id, avatar_url, created_at, site_name, location_name, pv_rated_watts, battery_capacity_wh, battery_min_soc, inverter_rated_va, tariff_import_per_kwh, tariff_export_per_kwh FROM users WHERE email = ?')
      .get(email.toLowerCase());
    return this._mapUserRow(row, true);
  }

  async findUserById(id, { includePasswordHash = false } = {}) {
    const columns = includePasswordHash
      ? 'id, name, email, password_hash, role, auth_provider, google_id, avatar_url, created_at, site_name, location_name, pv_rated_watts, battery_capacity_wh, battery_min_soc, inverter_rated_va, tariff_import_per_kwh, tariff_export_per_kwh'
      : 'id, name, email, role, auth_provider, google_id, avatar_url, created_at, site_name, location_name, pv_rated_watts, battery_capacity_wh, battery_min_soc, inverter_rated_va, tariff_import_per_kwh, tariff_export_per_kwh';
    const row = this.db.prepare(`SELECT ${columns} FROM users WHERE id = ?`).get(id);
    return this._mapUserRow(row, includePasswordHash);
  }

  async createUser({ name, email, passwordHash, role = 'operator', authProvider = 'local', googleId = null, avatarUrl = '', profile = {} }) {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const p = {
      siteName: profile.siteName || `${name.split(' ')[0]}'s Rooftop Microgrid`,
      locationName: profile.locationName || 'Bhadla Solar Park, Rajasthan',
      pvRatedWatts: Number(profile.pvRatedWatts || 4000),
      batteryCapacityWh: Number(profile.batteryCapacityWh || 10000),
      batteryMinSoc: Number(profile.batteryMinSoc || 10),
      inverterRatedVA: Number(profile.inverterRatedVA || 5000),
      tariffImportPerKwh: Number(profile.tariffImportPerKwh ?? 6.5),
      tariffExportPerKwh: Number(profile.tariffExportPerKwh ?? 3.5),
    };
    this.db
      .prepare(
        `INSERT INTO users (id, name, email, password_hash, role, auth_provider, google_id, avatar_url, created_at, site_name, location_name, pv_rated_watts, battery_capacity_wh, battery_min_soc, inverter_rated_va, tariff_import_per_kwh, tariff_export_per_kwh)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        name,
        email.toLowerCase(),
        passwordHash,
        role,
        authProvider,
        googleId,
        avatarUrl,
        createdAt,
        p.siteName,
        p.locationName,
        p.pvRatedWatts,
        p.batteryCapacityWh,
        p.batteryMinSoc,
        p.inverterRatedVA,
        p.tariffImportPerKwh,
        p.tariffExportPerKwh
      );
    return { id, name, email: email.toLowerCase(), role, authProvider, googleId, avatarUrl, createdAt, profile: p };
  }

  async linkGoogleAccount(id, { googleId, avatarUrl = '' }) {
    this.db
      .prepare('UPDATE users SET google_id = ?, avatar_url = ? WHERE id = ?')
      .run(googleId, avatarUrl, id);
    return this.findUserById(id);
  }

  async updateUserProfile(id, updates) {
    const existing = await this.findUserById(id);
    if (!existing) return null;
    const nextName = updates.name !== undefined ? updates.name : existing.name;
    const nextProfile = {
      siteName: updates.siteName !== undefined ? updates.siteName : existing.profile.siteName,
      locationName: updates.locationName !== undefined ? updates.locationName : existing.profile.locationName,
      pvRatedWatts: updates.pvRatedWatts !== undefined ? updates.pvRatedWatts : existing.profile.pvRatedWatts,
      batteryCapacityWh: updates.batteryCapacityWh !== undefined ? updates.batteryCapacityWh : existing.profile.batteryCapacityWh,
      batteryMinSoc: updates.batteryMinSoc !== undefined ? updates.batteryMinSoc : existing.profile.batteryMinSoc,
      inverterRatedVA: updates.inverterRatedVA !== undefined ? updates.inverterRatedVA : existing.profile.inverterRatedVA,
      tariffImportPerKwh: updates.tariffImportPerKwh !== undefined ? updates.tariffImportPerKwh : existing.profile.tariffImportPerKwh,
      tariffExportPerKwh: updates.tariffExportPerKwh !== undefined ? updates.tariffExportPerKwh : existing.profile.tariffExportPerKwh,
    };
    this.db
      .prepare(
        `UPDATE users SET name = ?, site_name = ?, location_name = ?, pv_rated_watts = ?, battery_capacity_wh = ?, battery_min_soc = ?, inverter_rated_va = ?, tariff_import_per_kwh = ?, tariff_export_per_kwh = ?
         WHERE id = ?`
      )
      .run(
        nextName,
        nextProfile.siteName,
        nextProfile.locationName,
        nextProfile.pvRatedWatts,
        nextProfile.batteryCapacityWh,
        nextProfile.batteryMinSoc,
        nextProfile.inverterRatedVA,
        nextProfile.tariffImportPerKwh,
        nextProfile.tariffExportPerKwh,
        id
      );
    return { ...existing, name: nextName, profile: nextProfile };
  }

  async updateUserPassword(id, passwordHash) {
    const result = this.db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, id);
    return result.changes > 0;
  }

  // --- Appliances ---
  async listAppliances(userId) {
    const rows = this.db
      .prepare('SELECT id, user_id, name, power, category, priority, is_on, created_at FROM appliances WHERE user_id = ? ORDER BY created_at ASC')
      .all(userId);
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      name: r.name,
      power: r.power,
      category: r.category,
      priority: r.priority,
      isOn: Boolean(r.is_on),
      createdAt: r.created_at,
    }));
  }

  async listActiveAppliancesForUser(userId) {
    const rows = this.db
      .prepare('SELECT id, user_id, name, power, category, priority, is_on FROM appliances WHERE user_id = ? AND is_on = 1')
      .all(userId);
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      name: r.name,
      power: r.power,
      category: r.category,
      priority: r.priority,
      isOn: Boolean(r.is_on),
    }));
  }

  async createAppliance(userId, { name, power, category = 'Other', priority = 'sheddable', isOn = false }) {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    this.db
      .prepare('INSERT INTO appliances (id, user_id, name, power, category, priority, is_on, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, userId, name, power, category, priority, isOn ? 1 : 0, createdAt);
    return { id, userId, name, power, category, priority, isOn: Boolean(isOn), createdAt };
  }

  async updateAppliance(userId, id, updates) {
    const existing = this.db
      .prepare('SELECT id, user_id, name, power, category, priority, is_on, created_at FROM appliances WHERE id = ? AND user_id = ?')
      .get(id, userId);
    if (!existing) return null;

    const next = {
      name: updates.name !== undefined ? updates.name : existing.name,
      power: updates.power !== undefined ? updates.power : existing.power,
      category: updates.category !== undefined ? updates.category : existing.category,
      priority: updates.priority !== undefined ? updates.priority : existing.priority,
      isOn: updates.isOn !== undefined ? Boolean(updates.isOn) : Boolean(existing.is_on),
    };

    this.db
      .prepare('UPDATE appliances SET name = ?, power = ?, category = ?, priority = ?, is_on = ? WHERE id = ? AND user_id = ?')
      .run(next.name, next.power, next.category, next.priority, next.isOn ? 1 : 0, id, userId);

    return {
      id: existing.id,
      userId: existing.user_id,
      ...next,
      createdAt: existing.created_at,
    };
  }

  async deleteAppliance(userId, id) {
    const result = this.db.prepare('DELETE FROM appliances WHERE id = ? AND user_id = ?').run(id, userId);
    return result.changes > 0;
  }

  async shedSheddableAppliances(userId) {
    const result = this.db
      .prepare("UPDATE appliances SET is_on = 0 WHERE user_id = ? AND priority = 'sheddable' AND is_on = 1")
      .run(userId);
    return result.changes;
  }

  // --- Alerts ---
  async listAlerts(userId, limit = 50) {
    const rows = this.db
      .prepare('SELECT id, user_id, title, message, severity, source, code, acknowledged, created_at FROM alerts WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(userId, limit);
    const seenActiveCodes = new Set();
    const deduped = [];
    for (const r of rows) {
      if (!r.acknowledged && r.code) {
        if (seenActiveCodes.has(r.code)) continue;
        seenActiveCodes.add(r.code);
      }
      deduped.push({
        id: r.id,
        userId: r.user_id,
        title: r.title,
        message: r.message,
        severity: r.severity,
        source: r.source,
        code: r.code,
        acknowledged: Boolean(r.acknowledged),
        createdAt: r.created_at,
      });
    }
    return deduped;
  }

  async createAlert({ userId, title, message, severity = 'info', source = 'simulator', code = null }) {
    if (code) {
      const active = this.db
        .prepare('SELECT id FROM alerts WHERE user_id = ? AND code = ? AND acknowledged = 0 LIMIT 1')
        .get(userId, code);
      if (active) {
        return null;
      }
    }
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    this.db
      .prepare('INSERT INTO alerts (id, user_id, title, message, severity, source, code, acknowledged, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)')
      .run(id, userId, title, message, severity, source, code, createdAt);
    return { id, userId, title, message, severity, source, code, acknowledged: false, createdAt };
  }

  async acknowledgeAlert(userId, id) {
    const result = this.db.prepare('UPDATE alerts SET acknowledged = 1 WHERE id = ? AND user_id = ?').run(id, userId);
    return result.changes > 0;
  }

  async acknowledgeAllAlerts(userId) {
    const result = this.db.prepare('UPDATE alerts SET acknowledged = 1 WHERE user_id = ? AND acknowledged = 0').run(userId);
    return result.changes;
  }

  // --- Spike Logs ---
  async listSpikeLogs(userId, limit = 30) {
    const rows = this.db
      .prepare('SELECT id, user_id, timestamp, expected_w, actual_w, excess_w, cause FROM spike_logs WHERE user_id = ? ORDER BY timestamp DESC LIMIT ?')
      .all(userId, limit);
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      timestamp: r.timestamp,
      expectedW: r.expected_w,
      actualW: r.actual_w,
      excessW: r.excess_w,
      cause: r.cause,
    }));
  }

  async createSpikeLog({ userId, expectedW, actualW, cause }) {
    const id = crypto.randomUUID();
    const timestamp = new Date().toISOString();
    const excessW = Math.max(0, actualW - expectedW);
    this.db
      .prepare('INSERT INTO spike_logs (id, user_id, timestamp, expected_w, actual_w, excess_w, cause) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, userId, timestamp, expectedW, actualW, excessW, cause);
    return { id, userId, timestamp, expectedW, actualW, excessW, cause };
  }

  // --- Telemetry Points ---
  async appendTelemetryPoint(userId, point) {
    this.db
      .prepare(
        `INSERT INTO telemetry_points
         (user_id, sim_date, time_label, timestamp_ms, generation_w, consumption_w, battery_soc, sunlight_pct, irradiance_wm2, battery_power_w, grid_power_w, fault_code, is_anomaly, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        point.simDate,
        point.time,
        point.timestampMs,
        point.generationW,
        point.consumptionW,
        point.batterySoc,
        point.sunlightPct,
        point.irradianceWm2,
        point.batteryPowerW,
        point.gridPowerW,
        point.faultCode || 'none',
        point.isAnomaly ? 1 : 0,
        point.source || 'simulator'
      );

    this.db
      .prepare(
        `DELETE FROM telemetry_points
         WHERE user_id = ? AND id NOT IN (
           SELECT id FROM telemetry_points WHERE user_id = ? ORDER BY timestamp_ms DESC LIMIT 1500
         )`
      )
      .run(userId, userId);
  }

  async listTelemetryPoints(userId, limit = 120) {
    const rows = this.db
      .prepare(
        `SELECT sim_date, time_label, timestamp_ms, generation_w, consumption_w, battery_soc, sunlight_pct, irradiance_wm2, battery_power_w, grid_power_w, fault_code, is_anomaly, source
         FROM telemetry_points WHERE user_id = ? ORDER BY timestamp_ms DESC LIMIT ?`
      )
      .all(userId, limit);
    return rows.reverse().map((r) => ({
      simDate: r.sim_date,
      time: r.time_label,
      timestampMs: r.timestamp_ms,
      generationW: r.generation_w,
      consumptionW: r.consumption_w,
      batterySoc: r.battery_soc,
      sunlightPct: r.sunlight_pct,
      irradianceWm2: r.irradiance_wm2,
      batteryPowerW: r.battery_power_w,
      gridPowerW: r.grid_power_w,
      faultCode: r.fault_code,
      isAnomaly: Boolean(r.is_anomaly),
      source: r.source,
    }));
  }

  async clearTelemetryPoints(userId) {
    this.db.prepare('DELETE FROM telemetry_points WHERE user_id = ?').run(userId);
  }

  // --- Daily & Monthly Summaries ---
  async listDailySummaries(userId) {
    const rows = this.db
      .prepare(
        `SELECT date, weather, total_gen_kwh, total_load_kwh, peak_gen_kw, grid_import_kwh, grid_export_kwh, self_sufficiency_pct, notes
         FROM daily_summaries WHERE user_id = ? ORDER BY date DESC`
      )
      .all(userId);
    return rows.map((r) => ({
      date: r.date,
      weather: r.weather,
      totalGeneration: r.total_gen_kwh,
      totalConsumption: r.total_load_kwh,
      peakGeneration: r.peak_gen_kw,
      gridImport: r.grid_import_kwh,
      gridExport: r.grid_export_kwh,
      selfSufficiency: r.self_sufficiency_pct,
      notes: r.notes,
    }));
  }

  async upsertDailySummary(userId, summary) {
    this.db
      .prepare(
        `INSERT INTO daily_summaries (user_id, date, weather, total_gen_kwh, total_load_kwh, peak_gen_kw, grid_import_kwh, grid_export_kwh, self_sufficiency_pct, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, date) DO UPDATE SET
           weather = excluded.weather,
           total_gen_kwh = excluded.total_gen_kwh,
           total_load_kwh = excluded.total_load_kwh,
           peak_gen_kw = excluded.peak_gen_kw,
           grid_import_kwh = excluded.grid_import_kwh,
           grid_export_kwh = excluded.grid_export_kwh,
           self_sufficiency_pct = excluded.self_sufficiency_pct,
           notes = excluded.notes`
      )
      .run(
        userId,
        summary.date,
        summary.weather,
        summary.totalGeneration,
        summary.totalConsumption,
        summary.peakGeneration,
        summary.gridImport,
        summary.gridExport,
        summary.selfSufficiency,
        summary.notes
      );
  }

  async listMonthlySummaries(userId) {
    const rows = this.db
      .prepare(
        `SELECT month_key, month_label, total_gen_kwh, total_load_kwh, grid_import_kwh, grid_export_kwh
         FROM monthly_summaries WHERE user_id = ? ORDER BY month_key ASC`
      )
      .all(userId);
    return rows.map((r) => ({
      monthKey: r.month_key,
      month: r.month_label,
      totalGeneration: r.total_gen_kwh,
      totalConsumption: r.total_load_kwh,
      gridImport: r.grid_import_kwh,
      gridExport: r.grid_export_kwh,
    }));
  }

  async upsertMonthlySummary(userId, summary) {
    this.db
      .prepare(
        `INSERT INTO monthly_summaries (user_id, month_key, month_label, total_gen_kwh, total_load_kwh, grid_import_kwh, grid_export_kwh)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, month_key) DO UPDATE SET
           month_label = excluded.month_label,
           total_gen_kwh = excluded.total_gen_kwh,
           total_load_kwh = excluded.total_load_kwh,
           grid_import_kwh = excluded.grid_import_kwh,
           grid_export_kwh = excluded.grid_export_kwh`
      )
      .run(
        userId,
        summary.monthKey,
        summary.month,
        summary.totalGeneration,
        summary.totalConsumption,
        summary.gridImport,
        summary.gridExport
      );
  }
}

module.exports = { SqliteStore };
