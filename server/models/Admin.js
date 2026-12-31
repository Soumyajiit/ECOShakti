const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 60,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['operator', 'admin'],
      default: 'operator',
    },
    authProvider: {
      type: String,
      enum: ['local', 'google'],
      default: 'local',
    },
    googleId: {
      type: String,
      sparse: true,
      default: null,
    },
    avatarUrl: {
      type: String,
      default: '',
    },
    profile: {
      siteName: { type: String, trim: true, maxlength: 80, default: 'ECOShakti Rooftop Microgrid' },
      locationName: { type: String, trim: true, maxlength: 80, default: 'Bhadla Solar Park, Rajasthan' },
      pvRatedWatts: { type: Number, min: 500, max: 50000, default: 4000 },
      batteryCapacityWh: { type: Number, min: 1000, max: 100000, default: 10000 },
      batteryMinSoc: { type: Number, min: 5, max: 50, default: 10 },
      inverterRatedVA: { type: Number, min: 500, max: 60000, default: 5000 },
      tariffImportPerKwh: { type: Number, min: 0.5, max: 50, default: 6.5 },
      tariffExportPerKwh: { type: Number, min: 0, max: 50, default: 3.5 },
    },
  },
  { timestamps: true }
);

UserSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  // Avoid double-hashing if a pre-computed bcrypt hash is passed
  if (typeof this.password === 'string' && this.password.startsWith('$2')) return;
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
});

module.exports = mongoose.models.user || mongoose.model('user', UserSchema);
