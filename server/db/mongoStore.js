const mongoose = require('mongoose');
const User = require('../models/Admin');

const ApplianceSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true, index: true },
    name: { type: String, required: true, trim: true },
    power: { type: Number, required: true, min: 1 },
    category: { type: String, default: 'Other' },
    priority: { type: String, enum: ['essential', 'sheddable'], default: 'sheddable' },
    isOn: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const AlertSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true, index: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    severity: { type: String, default: 'info' },
    source: { type: String, default: 'simulator' },
    code: { type: String, default: null },
    acknowledged: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const SpikeLogSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true, index: true },
    timestamp: { type: Date, default: Date.now },
    expectedW: { type: Number, required: true },
    actualW: { type: Number, required: true },
    excessW: { type: Number, required: true },
    cause: { type: String, required: true },
  },
  { timestamps: false }
);

const TelemetryPointSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true, index: true },
    simDate: String,
    time: String,
    timestampMs: { type: Number, index: true },
    generationW: Number,
    consumptionW: Number,
    batterySoc: Number,
    sunlightPct: Number,
    irradianceWm2: Number,
    batteryPowerW: Number,
    gridPowerW: Number,
    faultCode: { type: String, default: 'none' },
    isAnomaly: { type: Boolean, default: false },
    source: { type: String, default: 'simulator' },
  },
  { timestamps: false }
);
TelemetryPointSchema.index({ userId: 1, timestampMs: -1 });

const DailySummarySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
  date: { type: String, required: true },
  weather: String,
  totalGeneration: Number,
  totalConsumption: Number,
  peakGeneration: Number,
  gridImport: Number,
  gridExport: Number,
  selfSufficiency: Number,
  notes: String,
});
DailySummarySchema.index({ userId: 1, date: 1 }, { unique: true });

const MonthlySummarySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
  monthKey: { type: String, required: true },
  month: String,
  totalGeneration: Number,
  totalConsumption: Number,
  gridImport: Number,
  gridExport: Number,
});
MonthlySummarySchema.index({ userId: 1, monthKey: 1 }, { unique: true });

const Appliance = mongoose.models.Appliance || mongoose.model('Appliance', ApplianceSchema);
const Alert = mongoose.models.Alert || mongoose.model('Alert', AlertSchema);
const SpikeLog = mongoose.models.SpikeLog || mongoose.model('SpikeLog', SpikeLogSchema);
const TelemetryPoint = mongoose.models.TelemetryPoint || mongoose.model('TelemetryPoint', TelemetryPointSchema);
const DailySummary = mongoose.models.DailySummary || mongoose.model('DailySummary', DailySummarySchema);
const MonthlySummary = mongoose.models.MonthlySummary || mongoose.model('MonthlySummary', MonthlySummarySchema);

class MongoStore {
  constructor() {
    this.mode = 'mongodb';
  }

  async close() {
    await mongoose.disconnect();
  }

  _mapUserDoc(doc, includePasswordHash = false) {
    if (!doc) return null;
    const p = doc.profile || {};
    const mapped = {
      id: doc._id.toString(),
      name: doc.name,
      email: doc.email,
      role: doc.role || 'operator',
      authProvider: doc.authProvider || 'local',
      googleId: doc.googleId || null,
      avatarUrl: doc.avatarUrl || '',
      createdAt: doc.createdAt?.toISOString(),
      profile: {
        siteName: p.siteName || 'ECOShakti Rooftop Microgrid',
        locationName: p.locationName || 'Bhadla Solar Park, Rajasthan',
        pvRatedWatts: Number(p.pvRatedWatts || 4000),
        batteryCapacityWh: Number(p.batteryCapacityWh || 10000),
        batteryMinSoc: Number(p.batteryMinSoc || 10),
        inverterRatedVA: Number(p.inverterRatedVA || 5000),
        tariffImportPerKwh: Number(p.tariffImportPerKwh ?? 6.5),
        tariffExportPerKwh: Number(p.tariffExportPerKwh ?? 3.5),
      },
    };
    if (includePasswordHash) {
      mapped.passwordHash = doc.password;
    }
    return mapped;
  }

  async findUserByEmail(email) {
    const doc = await User.findOne({ email: email.toLowerCase() }).select('+password');
    return this._mapUserDoc(doc, true);
  }

  async findUserById(id, { includePasswordHash = false } = {}) {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    const query = User.findById(id);
    const doc = includePasswordHash ? await query.select('+password') : await query;
    return this._mapUserDoc(doc, includePasswordHash);
  }

  async createUser({ name, email, passwordHash, role = 'operator', authProvider = 'local', googleId = null, avatarUrl = '', profile = {} }) {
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
    const doc = await User.create({
      name,
      email: email.toLowerCase(),
      password: passwordHash,
      role,
      authProvider,
      googleId,
      avatarUrl,
      profile: p,
    });
    return this._mapUserDoc(doc, false);
  }

  async linkGoogleAccount(id, { googleId, avatarUrl = '' }) {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    const doc = await User.findByIdAndUpdate(
      id,
      { $set: { googleId, avatarUrl } },
      { new: true }
    );
    return this._mapUserDoc(doc, false);
  }

  async updateUserProfile(id, updates) {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    const setFields = {};
    if (updates.name !== undefined) setFields.name = updates.name;
    for (const key of [
      'siteName',
      'locationName',
      'pvRatedWatts',
      'batteryCapacityWh',
      'batteryMinSoc',
      'inverterRatedVA',
      'tariffImportPerKwh',
      'tariffExportPerKwh',
    ]) {
      if (updates[key] !== undefined) {
        setFields[`profile.${key}`] = updates[key];
      }
    }
    const doc = await User.findByIdAndUpdate(id, { $set: setFields }, { new: true });
    return this._mapUserDoc(doc, false);
  }

  async updateUserPassword(id, passwordHash) {
    if (!mongoose.Types.ObjectId.isValid(id)) return false;
    const res = await User.updateOne({ _id: id }, { $set: { password: passwordHash } });
    return res.matchedCount > 0;
  }

  async listAppliances(userId) {
    const docs = await Appliance.find({ userId }).sort({ createdAt: 1 }).lean();
    return docs.map((d) => ({
      id: d._id.toString(),
      userId: d.userId.toString(),
      name: d.name,
      power: d.power,
      category: d.category,
      priority: d.priority,
      isOn: d.isOn,
      createdAt: d.createdAt?.toISOString(),
    }));
  }

  async listActiveAppliancesForUser(userId) {
    const docs = await Appliance.find({ userId, isOn: true }).lean();
    return docs.map((d) => ({
      id: d._id.toString(),
      userId: d.userId.toString(),
      name: d.name,
      power: d.power,
      category: d.category,
      priority: d.priority,
      isOn: d.isOn,
    }));
  }

  async createAppliance(userId, data) {
    const doc = await Appliance.create({ userId, ...data });
    return {
      id: doc._id.toString(),
      userId: doc.userId.toString(),
      name: doc.name,
      power: doc.power,
      category: doc.category,
      priority: doc.priority,
      isOn: doc.isOn,
      createdAt: doc.createdAt?.toISOString(),
    };
  }

  async updateAppliance(userId, id, updates) {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    const doc = await Appliance.findOneAndUpdate({ _id: id, userId }, updates, { new: true });
    if (!doc) return null;
    return {
      id: doc._id.toString(),
      userId: doc.userId.toString(),
      name: doc.name,
      power: doc.power,
      category: doc.category,
      priority: doc.priority,
      isOn: doc.isOn,
      createdAt: doc.createdAt?.toISOString(),
    };
  }

  async deleteAppliance(userId, id) {
    if (!mongoose.Types.ObjectId.isValid(id)) return false;
    const res = await Appliance.deleteOne({ _id: id, userId });
    return res.deletedCount > 0;
  }

  async shedSheddableAppliances(userId) {
    const res = await Appliance.updateMany({ userId, priority: 'sheddable', isOn: true }, { isOn: false });
    return res.modifiedCount || 0;
  }

  async listAlerts(userId, limit = 50) {
    const docs = await Alert.find({ userId }).sort({ createdAt: -1 }).limit(limit).lean();
    const seenActiveCodes = new Set();
    const deduped = [];
    for (const d of docs) {
      if (!d.acknowledged && d.code) {
        if (seenActiveCodes.has(d.code)) continue;
        seenActiveCodes.add(d.code);
      }
      deduped.push({
        id: d._id.toString(),
        userId: d.userId.toString(),
        title: d.title,
        message: d.message,
        severity: d.severity,
        source: d.source,
        code: d.code,
        acknowledged: d.acknowledged,
        createdAt: d.createdAt?.toISOString(),
      });
    }
    return deduped;
  }

  async createAlert({ userId, title, message, severity = 'info', source = 'simulator', code = null }) {
    if (code) {
      const active = await Alert.findOne({ userId, code, acknowledged: false });
      if (active) return null;
    }
    const doc = await Alert.create({ userId, title, message, severity, source, code });
    return {
      id: doc._id.toString(),
      userId: doc.userId.toString(),
      title: doc.title,
      message: doc.message,
      severity: doc.severity,
      source: doc.source,
      code: doc.code,
      acknowledged: doc.acknowledged,
      createdAt: doc.createdAt?.toISOString(),
    };
  }

  async acknowledgeAlert(userId, id) {
    if (!mongoose.Types.ObjectId.isValid(id)) return false;
    const res = await Alert.updateOne({ _id: id, userId }, { acknowledged: true });
    return res.modifiedCount > 0;
  }

  async acknowledgeAllAlerts(userId) {
    const res = await Alert.updateMany({ userId, acknowledged: false }, { acknowledged: true });
    return res.modifiedCount || 0;
  }

  async listSpikeLogs(userId, limit = 30) {
    const docs = await SpikeLog.find({ userId }).sort({ timestamp: -1 }).limit(limit).lean();
    return docs.map((d) => ({
      id: d._id.toString(),
      userId: d.userId.toString(),
      timestamp: d.timestamp.toISOString(),
      expectedW: d.expectedW,
      actualW: d.actualW,
      excessW: d.excessW,
      cause: d.cause,
    }));
  }

  async createSpikeLog({ userId, expectedW, actualW, cause }) {
    const doc = await SpikeLog.create({
      userId,
      expectedW,
      actualW,
      excessW: Math.max(0, actualW - expectedW),
      cause,
    });
    return {
      id: doc._id.toString(),
      userId: doc.userId.toString(),
      timestamp: doc.timestamp.toISOString(),
      expectedW: doc.expectedW,
      actualW: doc.actualW,
      excessW: doc.excessW,
      cause: doc.cause,
    };
  }

  async appendTelemetryPoint(userId, point) {
    await TelemetryPoint.create({ userId, ...point });
    const count = await TelemetryPoint.countDocuments({ userId });
    if (count > 1500) {
      const oldest = await TelemetryPoint.find({ userId }).sort({ timestampMs: -1 }).skip(1500).select('_id').lean();
      if (oldest.length > 0) {
        await TelemetryPoint.deleteMany({ _id: { $in: oldest.map((o) => o._id) } });
      }
    }
  }

  async listTelemetryPoints(userId, limit = 120) {
    const docs = await TelemetryPoint.find({ userId }).sort({ timestampMs: -1 }).limit(limit).lean();
    return docs.reverse().map(({ _id, __v, userId: _u, ...rest }) => rest);
  }

  async clearTelemetryPoints(userId) {
    await TelemetryPoint.deleteMany({ userId });
  }

  async listDailySummaries(userId) {
    const docs = await DailySummary.find({ userId }).sort({ date: -1 }).lean();
    return docs.map(({ _id, __v, userId: _u, ...rest }) => rest);
  }

  async upsertDailySummary(userId, summary) {
    await DailySummary.updateOne(
      { userId, date: summary.date },
      { $set: { userId, ...summary } },
      { upsert: true }
    );
  }

  async listMonthlySummaries(userId) {
    const docs = await MonthlySummary.find({ userId }).sort({ monthKey: 1 }).lean();
    return docs.map(({ _id, __v, userId: _u, ...rest }) => rest);
  }

  async upsertMonthlySummary(userId, summary) {
    await MonthlySummary.updateOne(
      { userId, monthKey: summary.monthKey },
      { $set: { userId, ...summary } },
      { upsert: true }
    );
  }
}

module.exports = { MongoStore };
